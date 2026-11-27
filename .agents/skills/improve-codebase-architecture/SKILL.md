---
name: improve-codebase-architecture
description: >-
  Audit the codebase for shallow modules, tight coupling, and structural
  friction, produce a report with Mermaid diagrams, and align on refactors
  with the user before editing code.
---

# Improve Codebase Architecture

Audit repository structure to reduce fragmentation, consolidate shallow modules, and improve navigability.

## Steps

1. **Survey the codebase**
   - Check `LAST_RETRO.txt` and recent git history / project sessions since that timestamp to prioritize areas with active churn, alongside the broader directory layout, entry points, and module boundaries.
   - Identify:
     - **Shallow modules:** Wrappers or files whose interface is nearly as complex as their implementation.
     - **Tight coupling:** Domain logic mixed with I/O, framework, or storage details.
     - **Scattered ownership:** Single concepts split across multiple files without a clear owner.
     - **Testability friction:** Modules requiring heavy mocking or external services to test.

2. **Write the report**
   - Rank the top 2-5 structural findings by impact.
   - For each finding, include:
     - Current files/modules involved and why the structure creates friction.
     - A Mermaid diagram (`flowchart LR` or `flowchart TD`) comparing current vs. proposed boundaries.
     - Concrete trade-offs of the proposed change.

3. **Align before refactoring**
   - Do not edit code yet.
   - Walk through the findings with the user and resolve open questions on module boundaries, naming, and scope.
   - Implement only approved refactors as focused, incremental changes.
