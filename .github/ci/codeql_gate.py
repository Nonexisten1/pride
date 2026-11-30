"""Reject CodeQL security findings with a score of 7.0 or above."""

import json
from pathlib import Path
import sys


def blocking_rules(results_dir):
    reports = sorted(results_dir.glob("*.sarif"))
    if not reports:
        raise ValueError("CodeQL did not produce a SARIF report")

    blocked = set()
    for path in reports:
        report = json.loads(path.read_text(encoding="utf-8"))
        if not report["runs"]:
            raise ValueError(f"{path.name} has no analysis runs")

        for run in report["runs"]:
            tool = run["tool"]
            components = [tool["driver"], *tool.get("extensions", [])]
            rules = {
                rule["id"]: rule.get("properties", {})
                for component in components
                for rule in component.get("rules", [])
            }
            for result in run["results"]:
                rule_id = result["ruleId"]
                severity = rules[rule_id].get("security-severity", "0")
                if float(severity) >= 7.0:
                    blocked.add(rule_id)
    return blocked


if __name__ == "__main__":
    findings = blocking_rules(Path(sys.argv[1]))
    if findings:
        sys.exit(f"CodeQL High/Critical findings: {', '.join(sorted(findings))}")
