---
id: '0007'
title: "Onboard, upgrade, and extend platform-cdk from agent-first docs that cannot drift from the exports"
status: Accepted
created: 2026-12-24
persona: "Dev"
target_bc: "core"
feature: "FEAT-DOCS-07"
governing_prd: "PRD-0006"
scenarios:
  - "Every public export is documented in the construct reference"
  - "Every relative link in the consumer docs resolves"
  - "Compiled docs examples type-check and synthesize cleanly"
---

# US-0007 — Onboard, upgrade, and extend platform-cdk from agent-first docs that cannot drift from the exports

## Governing PRD
- [`PRD-0006: Agent-First Polyrepo Consumer Documentation`](../../product/accepted/prd-0006-agent-first-polyrepo-consumer-documentation.md)

## User Story

**As** Dev (typically an autonomous coding agent working in another polyrepo service),
**I want** platform-cdk's README and Diataxis docs to tell me where the library fits, which factory to use, how to bootstrap, upgrade, and extend it, and what every export does,
**So that** I can build or change a service's infrastructure correctly without reading `src/` or copying another consumer's stack, and trust that the docs match the pinned code.

## Acceptance Criteria

```gherkin
Scenario: Every public export is documented in the construct reference
  Given the symbols exported from src/index.ts, values and types
  When Dev runs `npm test`
  Then every exported symbol appears in an inline code span in docs/reference/constructs.md
```

```gherkin
Scenario: Every relative link in the consumer docs resolves
  Given README.md and every Markdown file under docs/ outside docs/project/
  When Dev runs `npm test`
  Then every relative Markdown link target exists in the repository
```

```gherkin
Scenario: Compiled docs examples type-check and synthesize cleanly
  Given the stack templates marked as compiled examples in the tutorial and the agent playbook
  When Dev runs `npm test`
  Then each type-checks under the repository's strict compiler options and synthesizes with zero unsuppressed AwsSolutions errors
```
