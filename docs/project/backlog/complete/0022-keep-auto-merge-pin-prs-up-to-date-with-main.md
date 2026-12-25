---
id: '0022'
title: "Keep auto-merge pin PRs up to date with main"
status: Complete
prs: ["#13"]
created: 2026-12-24
target_bc: core
dependencies:
  - TASK-0021
governing_adrs:
  - ADR-0017
governing_prds:
  - PRD-0005
governing_stories:
  - US-0005
---

# TASK-0022: Keep auto-merge pin PRs up to date with main

## Summary
Follow-up to ADR-0017 (platform-ci ADR-0016). `main` is now protected with strict required checks.

- Add `.github/workflows/update-pin-prs.yml`. On every push to `main` it calls platform-ci `reusable-update-pin-prs.yml` (platform-ci TASK-0032) with the platform App secrets. That runs **Update branch** on open auto-merge `platform-pins/*` PRs, so strict "up to date" protection no longer stalls them (identity-service #70 sat `BEHIND` until updated by hand).

## Acceptance Criteria
```gherkin
Scenario: A pin PR that fell behind main is updated and merges itself
  Given an open auto-merge platform-pins/<provider> PR and strict required checks on main
  When another PR merges into main
  Then update-pin-prs updates the pin PR branch with the platform App token, its checks re-run, and auto-merge completes
```

## Property Invariants
- None. Workflow configuration only.

## Mutation Testing Scope
- None.

## Definition of Done
1. `update-pin-prs.yml` calls `srmccray/platform-ci/.github/workflows/reusable-update-pin-prs.yml` at the same 40-char SHA as every other platform-ci reference, and `uv run platform-ci supply-chain` passes.
2. `uv run platform-ci invariants --all`, `uv run platform-ci specops-guard --check-graph` and `uv run spec-ops health` pass.
