---
name: retro
description: >-
  Review a completed session to identify agent friction and propose targeted
  improvements to the repository's agent environment (AGENTS.md,
  CODING_STANDARDS.md, automated checks, or navigation pointers).
---

# Session Retrospective

Audit the current session (or a specified transcript) and propose repository-level environment improvements that prevent recurring agent friction.

## Principle

Fix the environment, not the application code. For each point of friction, identify what in the repository allowed it to happen.

## Steps

1. **Inspect the session**
   - Review the current conversation or the specified transcript file.
   - Extract concrete friction events:
     - Excessive searching or wrong turns to locate files, commands, or conventions.
     - Errors a linter, typecheck, test, or script could have caught automatically.
     - Review misses or late-caught judgment calls.
     - Stale, missing, or bloated rules in root or folder-scoped `AGENTS.md` / `CODING_STANDARDS.md`.

2. **Assign each fix to the right target**
   - **Discovery friction** -> Add a concise pointer in the nearest applicable `AGENTS.md`.
   - **Mechanical error** -> Propose a lint rule, compiler flag, test, or script.
   - **Judgment call** -> Add or tighten a rule in the nearest applicable `CODING_STANDARDS.md`.
   - **Instruction bloat** -> Trim redundant prose from `AGENTS.md` or move it to tooling.

3. **Output ranked proposals**
   - Order by impact (highest first).
   - For each proposal, include:
     - **Evidence:** What happened in the session.
     - **Change:** Exact file or check to add, edit, or remove.
     - **Effect:** What failure mode it eliminates.

4. **Stop for approval**
   - Do not modify files until the user selects which proposals to apply.
