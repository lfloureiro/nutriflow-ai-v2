# Security policy

NutriFlow AI v2 is under active development. Passing automated checks is not a
certification of security, clinical suitability or data-protection compliance.

## Reporting a vulnerability

Use the repository's private vulnerability reporting feature:
[Report privately](https://github.com/lfloureiro/nutriflow-ai-v2/security/advisories/new).
Do not post credentials, personal records, health data or exploit details in public issues.
Include the affected revision, impact and a minimal reproduction with synthetic data.

## Automated controls

- CodeQL: Python, TypeScript/JavaScript and GitHub Actions; extended security queries.
- Dependency checks: npm audit, pip-audit and dependency review on pull requests.
- Secrets: full-history Gitleaks scan with redacted output; GitHub secret scanning
  and push protection are enabled on this repository.
- Trivy: production Docker configuration, application images and database image.
  Image reports include unfixed vulnerabilities and a CycloneDX SBOM.
- Regression tests: authentication, session revocation, forged cookies, cross-origin
  requests and access separation between accounts/families, alongside functional/UI tests.
- Actions pinned to verified commit SHAs; read-only tokens by default. Pull-request
  scans run on GitHub-hosted runners and never receive production data or credentials.
- Dependabot alerts/security updates and private vulnerability reporting are enabled.

The production workflow requires the same revision to pass functional validation
and the reusable security workflow before its deployment job may run. Security
scans also run on pull requests, main pushes and a weekly schedule. Scheduled scans
and Dependabot configuration become active after these files reach the default branch.

## Blocking policy

Secret detections, high/critical npm advisories, any pip-audit advisory, CodeQL
security findings with CVSS >= 7, and high/critical container/configuration findings
fail the gate. Missing reports and scanner failures also fail it. Lower-severity
findings remain visible in reports/alerts. No broad ignore list is configured.

Unfixed findings are not automatically accepted. A future exception must identify
the CVE, component/image digest, applicability, compensating controls, owner and
expiry, and be reviewed independently of the dependency update. Updating a scanner
or deleting its output is not remediation.

## Personal-data readiness

Before processing real personal or health data, replace test credentials and review
access control, account recovery, privacy/retention/deletion, AI-provider data flows,
encrypted backups and restore tests, logs, TLS/proxy configuration and incident response.
Repository/production protection rules and isolation of the production runner must
also be completed; CI configuration alone cannot prevent an authorized workflow
change or an older workflow revision from bypassing a gate.

See [the CI coverage and rollout notes](docs/operations/security-ci.md).
