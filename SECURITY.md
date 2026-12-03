# Security Policy

## Reporting a vulnerability

Please **do not** report security vulnerabilities through public issues.

Report them privately through the **Security → Report a vulnerability** tab of this repository (GitHub Private Vulnerability Reporting). Include:

- the type of issue and its impact,
- steps to reproduce,
- the affected version or commit.

Reports are answered as soon as possible. Once a fix is released, the reporter is credited in the release notes if they wish.

Areas of particular interest: the OAuth flow and session cookie (`/auth/*`, `/api/token`), anything that could expose a Google refresh token, access to Drive files beyond the `drive.file` scope, permission checks on shared trees and suggestions, and XSS through tree content imported from GEDCOM, CSV, or a relative's shared tree.

## Supported versions

Security fixes are released only for the latest version on the `main` branch.
