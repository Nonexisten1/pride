"""Check the CI graph with Python 3 and PyYAML from the repository root."""

from pathlib import Path
import unittest

import yaml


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
            "sonar": {"prepare"},
            "quality": {"lint", "sast", "sonar"},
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
        for scanner in ("sast", "sonar"):
            self.assertIn("external-scans == 'true'", self.jobs[scanner]["if"])
        self.assertIn("EXTERNAL_SCANS", str(self.jobs["quality"]["steps"]))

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
        self.assertIn("refs/heads/main", job["if"])
        self.assertEqual(job["environment"], "staging")
        self.assertFalse(job["concurrency"]["cancel-in-progress"])
        names = [step.get("name") for step in job["steps"]]
        self.assertLess(names.index("Deploy"), names.index("Smoke"))


if __name__ == "__main__":
    unittest.main()
