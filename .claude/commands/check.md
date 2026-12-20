---
description: Run lint, typecheck, unit tests and build (the pre-commit gate)
---

Run `npm run lint && npm run typecheck && npm test && npm run build` and report the result of each step.
If UI or demo files changed, also run `npm run test:e2e`. Do not commit if any step fails; fix it first and
show the output.
