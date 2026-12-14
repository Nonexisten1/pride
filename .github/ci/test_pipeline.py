"""Check the CI graph with Python 3 and PyYAML from the repository root."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import yaml

from codeql_gate import blocking_rules
from normalize_lcov import normalize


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
        self.assertNotIn("ENABLE_PR_SCANS", condition)
        self.assertIn("external-scans == 'true'", self.jobs["sonar"]["if"])
        self.assertIn("EXTERNAL_SCANS", str(self.jobs["quality"]["steps"]))
        self.assertIn("head.repo.full_name != github.repository", str(self.jobs["backend"]["steps"]))
        self.assertIn("github.event_name == 'workflow_dispatch'", str(self.jobs["backend"]["steps"]))
        self.assertIn("exit 1", self.jobs["backend"]["steps"][0]["run"])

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
        self.assertNotIn("if", gate)
        self.assertIn(analyze["with"]["output"], gate["run"])
        self.assertIn('"$SAST" == success', self.jobs["quality"]["steps"][0]["run"])

    def test_sonar_imports_both_unit_coverage_reports(self):
        unit = self.jobs["unit"]
        upload = next(step for step in unit["steps"] if step.get("uses", "").startswith("actions/upload-artifact@"))
        normalize_step = next(step for step in unit["steps"] if "normalize_lcov.py" in step.get("run", ""))
        self.assertEqual(normalize_step["working-directory"], ".")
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

    def test_pipeline_runs_its_contract_tests_and_preserves_browser_traces(self):
        steps = self.jobs["prepare"]["steps"]
        self.assertTrue(any("test_pipeline.py" in step.get("run", "") for step in steps))
        e2e = self.jobs["e2e"]["steps"]
        browser = next(step for step in e2e if step.get("name") == "Run frontend HTTP and browser tests")
        artifact = next(step for step in e2e if step.get("with", {}).get("name") == "playwright-traces")
        self.assertIn("--trace retain-on-failure", browser["run"])
        self.assertEqual(artifact["if"], "failure()")
        self.assertIn("trace.zip", artifact["with"]["path"])
        self.assertTrue(artifact["with"]["include-hidden-files"])

    def test_candidate_upgrades_the_database_from_the_event_base(self):
        steps = self.jobs["integration"]["steps"]
        checkout = next(step for step in steps if step.get("uses", "").startswith("actions/checkout@"))
        upgrade = next(step for step in steps if "migration-upgrade.sh" in step.get("run", ""))
        self.assertEqual(checkout["with"]["fetch-depth"], 0)
        self.assertIn("github.event.pull_request.base.sha", upgrade["env"]["CI_BASE_SHA"])
        self.assertIn("github.event.before", upgrade["env"]["CI_BASE_SHA"])

    def test_lcov_keeps_mapped_branches_and_fails_on_invalid_locations(self):
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            source = root / "backend/src/example.ts"
            source.parent.mkdir(parents=True)
            source.write_text("export const ready = true\n", encoding="utf-8")
            lcov = ("SF:src/example.ts\nDA:1,1\nBRDA:1,0,0,1\nBRDA:1,0,1,-\n"
                    "BRDA:undefined,0,2,1\nBRF:3\nBRH:2\nend_of_record\n")
            clean, dropped = normalize("backend", lcov, root)
            self.assertEqual(dropped, 1)
            self.assertEqual(clean, "SF:backend/src/example.ts\nDA:1,1\nBRDA:1,0,0,1\n"
                             "BRDA:1,0,1,-\nBRF:2\nBRH:1\nend_of_record\n")
            with self.assertRaisesRegex(ValueError, "Invalid LCOV location"):
                normalize("backend", lcov.replace("DA:1,1", "DA:2,1"), root)
            with self.assertRaisesRegex(ValueError, "Unexpected LCOV source"):
                normalize("backend", lcov.replace("src/example.ts", "src/../../other.ts"), root)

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
        self.assertLess(names.index("Smoke"), names.index("Rotate staging images"))
        rotation = job["steps"][names.index("Rotate staging images")]
        self.assertNotIn("if", rotation)
        self.assertIn("STAGING_IMAGE_ROTATION", rotation["env"]["ROTATION"])
        self.assertIn("deploy/rotate_images.py", rotation["run"])

    def test_staging_workflow_delivers_and_checks_monitoring_when_enabled(self):
        release = self.jobs["release"]
        self.assertEqual(release["env"]["STAGING_GRAFANA_URL"], "${{ vars.STAGING_GRAFANA_URL }}")
        steps = {step.get("name"): step.get("run", "") for step in release["steps"]}
        self.assertIn("monitoring.compose.yaml", steps["Deploy"])
        self.assertIn(".monitoring-$GITHUB_SHA.tar.gz", steps["Deploy"])
        self.assertIn("/api/health", steps["Smoke"])
        self.assertIn("%/health}/metrics", steps["Smoke"])
        self.assertIn("staging-smoke.mjs", steps["Smoke"])

    def test_release_syncs_base_compose_and_probes_public_chat(self):
        root = Path(__file__).resolve().parents[2]
        steps = {step.get("name"): step.get("run", "") for step in self.jobs["release"]["steps"]}
        self.assertIn("deploy/compose.yaml", steps["Deploy"])
        self.assertIn("${STAGING_FRONTEND_URL%/}", steps["Smoke"])
        services = yaml.safe_load((root / "deploy/compose.yaml").read_text(encoding="utf-8"))["services"]
        self.assertIn("STORE_CORS", services["frontend"]["environment"]["PORTAL_ORIGIN"])
        script = (root / "deploy/staging.sh").read_text(encoding="utf-8")
        deploy, _, smoke = script.partition("  smoke)")
        self.assertLess(deploy.index(".compose.yaml.pending compose.yaml"), deploy.index('pull "${services[@]}"'))
        self.assertIn("/chat-live", smoke)
        self.assertIn("1008", smoke)

    def test_staging_delivers_upload_settings_for_the_deployed_backend(self):
        root = Path(__file__).resolve().parents[2]
        steps = {step.get("name"): step.get("run", "") for step in self.jobs["release"]["steps"]}
        deploy = steps["Deploy"]
        self.assertLess(deploy.index("deploy/uploads.compose.yaml"), deploy.index("bash -s -- deploy"))
        upload_config = yaml.safe_load((root / "deploy/uploads.compose.yaml").read_text(encoding="utf-8"))
        backend = upload_config["services"]["backend"]
        self.assertIn("environment", backend)
        self.assertIn("volumes", backend)
        self.assertIn("MEDUSA_FILE_BASE_URL", backend["environment"])
        self.assertIn("medusa-uploads:/app/.medusa/server/static", backend["volumes"])
        self.assertEqual(upload_config["volumes"]["medusa-uploads"]["name"], "pride-staging-medusa-uploads")
        staging = (root / "deploy/staging.sh").read_text(encoding="utf-8")
        self.assertIn("-f compose.yaml -f uploads.compose.yaml", staging)
        self.assertIn("MEDUSA_FILE_BASE_URL", staging.partition("  smoke)")[2])
        self.assertIn("upload_volume", staging.partition("  smoke)")[2])

    def test_admission_checks_exercise_the_form_without_external_credentials(self):
        integration = next(step for step in self.jobs["integration"]["steps"]
                           if step.get("name") == "Run backend integration tests")
        self.assertEqual(integration["env"]["DADATA_API_KEY"], "")
        self.assertIn("test:admission", integration["run"])
        images = next(step for step in self.jobs["e2e"]["steps"]
                      if step.get("name") == "Start the scanned images")
        self.assertIn("-e DADATA_API_KEY=", images["run"])
        self.assertNotIn("secrets.DADATA", images["run"])

    def test_integration_uses_a_trusted_starttls_test_inbox(self):
        steps = {step.get("name"): step for step in self.jobs["integration"]["steps"]}
        self.assertIn("--smtp-require-starttls", steps["Start test SMTP inbox"]["run"])
        self.assertEqual(steps["Run backend integration tests"]["env"]["NODE_EXTRA_CA_CERTS"],
                         "${{ runner.temp }}/mailpit-tls/cert.pem")

    def test_only_staging_deploy_receives_the_gmail_secret(self):
        root = Path(__file__).resolve().parents[2]
        steps = self.jobs["release"]["steps"]
        deploy = next(step for step in steps if step.get("name") == "Deploy")
        self.assertEqual(deploy["env"]["SMTP_USER"], "${{ vars.SMTP_USER }}")
        self.assertEqual(deploy["env"]["SMTP_PASSWORD"], "${{ secrets.SMTP_PASSWORD }}")
        for name, job in self.jobs.items():
            if name != "release":
                self.assertNotIn("secrets.SMTP_PASSWORD", str(job))
        self.assertIn('fi | ssh', deploy["run"])
        self.assertNotIn("secrets.SMTP_PASSWORD", deploy["run"])
        config = yaml.safe_load((root / "deploy/uploads.compose.yaml").read_text(encoding="utf-8"))
        self.assertEqual(set(config["services"]), {"backend", "worker"})
        worker = config["services"]["worker"]
        self.assertEqual(worker["environment"]["MEDUSA_WORKER_MODE"], "worker")
        self.assertEqual(config["services"]["backend"]["environment"]["MEDUSA_WORKER_MODE"], "server")
        self.assertIn({"path": ".smtp.env", "required": False}, worker["env_file"])
        self.assertNotIn("ports", worker)
        for service in config["services"].values():
            self.assertIn({"path": ".smtp.env", "required": False}, service["env_file"])
            self.assertIn({"path": ".env.invitation"}, service["env_file"])
            self.assertEqual(service["environment"]["EMAIL_DELIVERY_MODE"], "${EMAIL_DELIVERY_MODE:-allowlist}")

    def test_staging_verifies_backup_before_migrating(self):
        root = Path(__file__).resolve().parents[2]
        staging = (root / "deploy/staging.sh").read_text(encoding="utf-8")
        self.assertIn("--exclude-table-data=public.portal_mail_control", staging)
        self.assertIn("pg_restore --exit-on-error", staging)
        self.assertIn('dropdb "$restore_db"', staging)
        self.assertLess(staging.index('verify_backup "$backup"'), staging.index("db:migrate"))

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
