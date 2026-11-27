# AGENTS.md

## Scope & Hierarchy

`AGENTS.md` and `CODING_STANDARDS.md` may exist at the repository root and in any subdirectory.
- Before editing files, read the root `AGENTS.md` and any `AGENTS.md` in ancestor directories of the target files.
- Subdirectory files extend or override parent rules for that subtree.
- Keep `AGENTS.md` minimal. Put code review criteria in `CODING_STANDARDS.md`, and enforce mechanical rules with linters, typecheckers, or tests.

## Workflow

1. **Implement**
   - Read relevant files and applicable `AGENTS.md` / `CODING_STANDARDS.md` before editing.
   - Keep changes scoped to the task.
   - Run available verification commands (typecheck, lint, tests) before review.

2. **Review** (for significant changes)
   - After implementation and local checks pass, invoke a read-only `research` subagent. Skip this for trivial edits (e.g., typos, minor doc tweaks, or one-line config changes).
   - Instruct it to:
     - Read the root `CODING_STANDARDS.md` and any `CODING_STANDARDS.md` in directories (or ancestors) of modified files.
     - Inspect `git status`, `git diff`, and any new untracked files.
     - Return findings grouped as **Blocking**, **Suggestions**, and **Nitpicks**.
   - Resolve all **Blocking** findings, re-run verification, and re-review if changes are substantial.
