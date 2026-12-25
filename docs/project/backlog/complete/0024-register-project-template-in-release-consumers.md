---
id: '0024'
title: "Register srmccray/project-template in first-party release consumers"
status: Complete
prs: ["#22"]
created: 2026-12-25
target_bc: core
dependencies:
  - TASK-0023
governing_adrs:
  - ADR-0017
governing_prds:
  - PRD-0005
governing_stories:
  - US-0005
---

# TASK-0024: Register `srmccray/project-template` in first-party release consumers

## Summary
Add `"srmccray/project-template"` to `[tool.platform_ci.release].consumers` in `pyproject.toml` so future tagged `@srmccray/platform-cdk` releases automatically open SHA-pin update PRs against `srmccray/project-template`.

## Acceptance Criteria
```gherkin
Scenario: platform-cdk release dispatch includes srmccray/project-template
  Given srmccray/project-template consumes @srmccray/platform-cdk by immutable SHA
  When pyproject.toml [tool.platform_ci.release].consumers is read
  Then srmccray/project-template is listed alongside existing first-party consumers
```

## Property Invariants
- None. Configuration-only change.

## Mutation Testing Scope
- None.

## Definition of Done
1. `pyproject.toml` includes `"srmccray/project-template"` in `[tool.platform_ci.release].consumers`.
2. `uv run spec-ops health`, `uv run platform-ci invariants --all`, and `uv run platform-ci specops-guard --check-graph` pass.
