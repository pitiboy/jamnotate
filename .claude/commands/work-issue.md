---
description: Work on GitHub issue N end to end following AGENTS.md
argument-hint: <issue number>
---

Work on issue #$ARGUMENTS of this repository.

1. Read the issue (`gh api repos/{owner}/{repo}/issues/$ARGUMENTS`), the PRD (#1) and AGENTS.md.
2. Restate the acceptance criteria. If the issue needs an owner decision, open a `decision` issue with the
   options and your recommendation and stop.
3. Implement with tests first where practical. Keep commits small and single-purpose.
4. Run `/check` (and `npm run test:e2e` for UI changes). For gateway/API changes run the `gateway-reviewer`
   agent and address its findings.
5. Commit with an English imperative message referencing the issue (`Closes #$ARGUMENTS` on the last commit).
6. Comment on the issue: what was done and how it was verified.
