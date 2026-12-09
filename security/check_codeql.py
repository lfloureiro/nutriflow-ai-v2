"""Fail closed on missing SARIF or CodeQL security findings with CVSS >= 7."""

import json
import sys
from pathlib import Path


def high_findings(report: dict) -> list[str]:
    findings = []
    for run in report.get("runs", []):
        rules = {
            rule["id"]: rule
            for rule in run.get("tool", {}).get("driver", {}).get("rules", [])
        }
        for result in run.get("results", []):
            rule = rules.get(result.get("ruleId"), {})
            score = rule.get("properties", {}).get("security-severity")
            if score is not None and float(score) >= 7:
                findings.append(f"{result.get('ruleId')} (CVSS {score})")
    return findings


def main():
    reports = list(Path(sys.argv[1]).glob("*.sarif"))
    if not reports:
        raise SystemExit("CodeQL did not produce a SARIF report.")
    findings = []
    for path in reports:
        report = json.loads(path.read_text(encoding="utf-8"))
        if not report.get("runs"):
            raise SystemExit(f"Empty CodeQL report: {path.name}")
        findings.extend(high_findings(report))
    if findings:
        raise SystemExit("Blocking CodeQL findings: " + ", ".join(findings))
    print("CodeQL reports checked: no high/critical security findings.")


if __name__ == "__main__":
    main()
