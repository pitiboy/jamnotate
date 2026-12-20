# Security policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report vulnerabilities privately through GitHub's
[private vulnerability reporting](https://github.com/pitiboy/jamnotate/security/advisories/new)
("Security" tab, "Report a vulnerability"). Include the affected version or commit, the steps to
reproduce, and the impact you expect.

You can expect an acknowledgement within a week. Fixes are released as a patch version and announced in a
GitHub security advisory once a fix is available.

## Supported versions

Only the latest released minor version receives security fixes.

## Scope

In scope: the browser bundle, the gateway core, the Cloudflare adapter and the notification adapters in this
repository. The threat model and the hardening rules are documented in [`docs/security.md`](docs/security.md).
