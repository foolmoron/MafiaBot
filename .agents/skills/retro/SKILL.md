---
name: retro
description: >-
    Review all project sessions since LAST_RETRO.txt to identify agent friction,
    audit codebase architecture (via improve-codebase-architecture), and propose
    targeted improvements to the repository's agent environment and structure.
---

# Project Retrospective

Audit all sessions for this project since the timestamp in `LAST_RETRO.txt` (plus the current session if relevant) to propose repository-level environment improvements and codebase architecture refactors.

## Principle

Fix the environment, not the application code. For each point of friction, identify what in the repository allowed it to happen.

## Steps

1. **Gather sessions since `LAST_RETRO.txt`**
    - Read `LAST_RETRO.txt` at the repo root to get the cutoff timestamp.
    - List all conversations for this project since that timestamp (using the `conversations` skill / `ConversationService/ListConversations` with `projectId: "$ANTIGRAVITY_PROJECT_ID"`, or by checking `<appDataDir>/brain/<conversation-id>/.system_generated/logs/transcript.jsonl` files modified after the timestamp).
    - Inspect each matching session's `transcript.jsonl` (using `transcript_full.jsonl` only for truncated fields that matter).

2. **Extract concrete friction events**
    - Across all inspected sessions, extract recurring or high-impact friction:
        - Excessive searching or wrong turns to locate files, commands, or conventions.
        - Errors a linter, typecheck, test, or script could have caught automatically.
        - Review misses or late-caught judgment calls.
        - Stale, missing, or bloated rules in root or folder-scoped `AGENTS.md` / `CODING_STANDARDS.md`.

3. **Assign each fix to the right target**
    - **Discovery friction** -> Add a concise pointer in the nearest applicable `AGENTS.md`.
    - **Mechanical error** -> Propose a lint rule, compiler flag, test, or script.
    - **Judgment call** -> Add or tighten a rule in the nearest applicable `CODING_STANDARDS.md`.
    - **Instruction bloat** -> Trim redundant prose from `AGENTS.md` or move it to tooling.

4. **Run the codebase architecture audit**
    - Follow the `improve-codebase-architecture` skill (`.agents/skills/improve-codebase-architecture/SKILL.md`), focusing especially on areas touched in sessions/commits since `LAST_RETRO.txt`, and include its ranked structural findings alongside the environment proposals.

5. **Output ranked proposals**
    - Order by impact (highest first), grouped into **Agent Environment** and **Codebase Architecture**.
    - For each environment proposal, include:
        - **Evidence:** What happened across the inspected sessions (link conversations with `[<label>](conversation://<conversation-id>)`).
        - **Change:** Exact file or check to add, edit, or remove.
        - **Effect:** What failure mode it eliminates.
    - For each architecture finding, include the Mermaid diagram and trade-offs per `improve-codebase-architecture`.

6. **Stop for approval, then record timestamp**
    - Do not modify files until the user selects which proposals/refactors to apply.
    - Once approved changes are applied (or the retro concludes), update `LAST_RETRO.txt` with the current ISO-8601 UTC timestamp.
