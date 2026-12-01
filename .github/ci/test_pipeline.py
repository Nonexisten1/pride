"""Check the CI graph with Python 3 and PyYAML from the repository root."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import yaml

from codeql_gate import blocking_rules


class PipelineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parents[2]
        workflow = root / ".github/workflows/ci.yml"
        cls.jobs = yaml.safe_load(workflow.read_text(encoding="utf-8"))["jobs"]
        cls.legacy = workflow.with_name("integration.yml")

    def test_single_workflow_has_ordered_release_stages(self):
        edges = {
            "lint": {"prepare"},
            "sast": {"prepare"},
            "unit": {"prepare"},
            "sonar": {"prepare", "unit"},
            "quality": {"lint", "sast", "unit", "sonar"},
            "test": {"quality"},
            "integration": {"quality"},
            "build": {"test", "integration"},
            "scan": {"build"},
            "e2e": {"scan"},
            "publish": {"backend", "frontend", "scan", "e2e"},
            "release": {"publish"},
        }
        for name, required in edges.items():
            with self.subTest(job=name):
                needs = self.jobs[name]["needs"]
                self.assertLessEqual(required, {needs} if isinstance(needs, str) else set(needs))
        self.assertFalse(self.legacy.exists())

    def test_required_checks_fail_on_incomplete_pipeline(self):
        for name in ("backend", "frontend"):
            with self.subTest(job=name):
                job = self.jobs[name]
                self.assertIn("always()", job["if"])
                self.assertIn("e2e", job["needs"])
                self.assertIn("needs.e2e.result", str(job["steps"]))

    def test_secret_scanners_are_limited_to_trusted_events(self):
        condition = self.jobs["prepare"]["outputs"]["external-scans"]
        self.assertIn("refs/heads/main", condition)
        self.assertIn("github.event.pull_request.head.repo.full_name == github.repository", condition)
        self.assertIn("external-scans == 'true'", self.jobs["sonar"]["if"])
        self.assertIn("EXTERNAL_SCANS", str(self.jobs["quality"]["steps"]))

    def test_codeql_is_required_without_scanner_credentials(self):
        sast = self.jobs["sast"]
        self.assertNotIn("if", sast)
        self.assertNotIn("environment", sast)
        self.assertNotIn("secrets.", str(sast))
        self.assertEqual(sast["permissions"], {"contents": "read", "security-events": "write"})
        steps = sast["steps"]
        init = next(step for step in steps if step.get("uses", "").startswith("github/codeql-action/init@"))
        analyze = next(step for step in steps if step.get("uses", "").startswith("github/codeql-action/analyze@"))
        gate = next(step for step in steps if step.get("name") == "Reject High and Critical findings")
        self.assertEqual(init["with"]["languages"], "javascript-typescript")
        self.assertIn("refs/heads/main", gate["if"])
        self.assertIn("github.event_name == 'merge_group'", gate["if"])
        self.assertIn(analyze["with"]["output"], gate["run"])
        self.assertIn('"$SAST" == success', self.jobs["quality"]["steps"][0]["run"])

    def test_sonar_imports_both_unit_coverage_reports(self):
        unit = self.jobs["unit"]
        upload = next(step for step in unit["steps"] if step.get("uses", "").startswith("actions/upload-artifact@"))
        self.assertEqual(unit["strategy"]["matrix"]["component"], ["backend", "frontend"])
        self.assertEqual(upload["with"]["name"], "lcov-${{ matrix.component }}")
        self.assertEqual(upload["with"]["if-no-files-found"], "error")

        steps = self.jobs["sonar"]["steps"]
        download = next(step for step in steps if step.get("uses", "").startswith("actions/download-artifact@"))
        scan = next(step for step in steps if step.get("uses", "").startswith("SonarSource/sonarqube-scan-action@"))
        self.assertEqual(download["with"]["pattern"], "lcov-*")
        self.assertEqual(download["with"]["path"], ".coverage")
        self.assertLess(steps.index(download), steps.index(scan))
        self.assertIn("-Dsonar.javascript.lcov.reportPaths=.coverage/backend.lcov,.coverage/frontend.lcov", scan["with"]["args"])
        self.assertIn('"$UNIT" == success', self.jobs["quality"]["steps"][0]["run"])

    def test_pr_stages_check_direct_dependencies_after_optional_scans(self):
        for name in ("test", "integration", "build", "scan", "e2e"):
            with self.subTest(job=name):
                job = self.jobs[name]
                condition = job.get("if", "")
                self.assertIn("!cancelled()", condition)
                dependencies = job["needs"]
                if isinstance(dependencies, str):
                    dependencies = [dependencies]
                for dependency in dependencies:
                    self.assertIn(f"needs.{dependency}.result == 'success'", condition)

    def test_sonar_cloud_receives_the_organization_key(self):
        steps = self.jobs["sonar"]["steps"]
        setup = next(step for step in steps if step.get("name") == "Check SonarQube setup")
        scan = next(step for step in steps if step.get("uses", "").startswith("SonarSource/sonarqube-scan-action@"))
        self.assertIn("vars.SONAR_ORGANIZATION", setup["env"].get("SONAR_ORGANIZATION", ""))
        self.assertIn("sonarcloud.io", setup["run"])
        self.assertIn("-Dsonar.organization=", scan["with"]["args"])
        self.assertIn("vars.SONAR_ORGANIZATION", scan["with"]["args"])

    def test_deploy_and_smoke_share_environment_lock(self):
        job = self.jobs["release"]
        self.assertEqual(job["if"], "github.ref == 'refs/heads/main' && vars.STAGING_ENABLED == 'true'")
        self.assertEqual(self.jobs["publish"]["if"], "github.ref == 'refs/heads/main'")
        self.assertEqual(job["environment"], "staging")
        self.assertFalse(job["concurrency"]["cancel-in-progress"])
        names = [step.get("name") for step in job["steps"]]
        self.assertLess(names.index("Deploy"), names.index("Smoke"))

    def test_staging_workflow_delivers_and_checks_monitoring_when_enabled(self):
        release = self.jobs["release"]
        self.assertEqual(release["env"]["STAGING_GRAFANA_URL"], "${{ vars.STAGING_GRAFANA_URL }}")
        steps = {step.get("name"): step.get("run", "") for step in release["steps"]}
        self.assertIn("monitoring.compose.yaml", steps["Deploy"])
        self.assertIn(".monitoring-$GITHUB_SHA.tar.gz", steps["Deploy"])
        self.assertIn("/api/health", steps["Smoke"])
        self.assertIn("%/health}/metrics", steps["Smoke"])

    def test_codeql_release_gate_uses_sarif_security_scores(self):
        rules = [
            {"id": "medium", "properties": {"security-severity": "6.9"}},
            {"id": "high", "properties": {"security-severity": "7.0"}},
            {"id": "critical", "properties": {"security-severity": "9.8"}},
            {"id": "quality", "properties": {"problem.severity": "error"}},
        ]
        run = {
            "tool": {"driver": {"rules": rules[:2]}, "extensions": [{"rules": rules[2:]}]},
            "results": [],
        }
        with TemporaryDirectory() as temp_dir:
            directory = Path(temp_dir)
            report = directory / "javascript.sarif"
            with self.assertRaisesRegex(ValueError, "did not produce"):
                blocking_rules(directory)
            for rule_ids, expected in (
                ([], set()),
                (["medium", "quality"], set()),
                (["medium", "high", "critical", "quality"], {"high", "critical"}),
            ):
                with self.subTest(rule_ids=rule_ids):
                    run["results"] = [{"ruleId": rule_id} for rule_id in rule_ids]
                    report.write_text(json.dumps({"runs": [run]}), encoding="utf-8")
                    self.assertEqual(blocking_rules(directory), expected)


if __name__ == "__main__":
    unittest.main()
