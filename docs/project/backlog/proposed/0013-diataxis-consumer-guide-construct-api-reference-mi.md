---
id: '0013'
title: Diataxis consumer guide construct API reference migration runbook and first
  release SHA
status: Proposed
dependencies:
- TASK-0011
governing_adrs:
- ADR-0013
- ADR-0014
- ADR-0015
governing_prds:
- PRD-0005
governing_stories:
- US-0005
- US-0006
target_bc: core
---

# TASK-0013: Diataxis consumer guide construct API reference migration runbook and first release SHA

## Summary
Author Diataxis docs and cut the first consumable SHA:
- `README.md` (root): install via `git+https://github.com/srmccray/platform-cdk.git#<sha>` with `npm ci --ignore-scripts`, plus a 60-line Project #3 example stack.
- `docs/reference/constructs.md`: every export, its props, default logical IDs, `ids` overrides and output keys.
- `docs/how-to/migrate-existing-service.md`: the zero-replacement runbook (baseline synth → swap → synth diff → `cdk diff` → `platform-ci aws-preflight --fail-on-replacement`), including the parity traps found during extraction: `enforceSSL` on PortalBucket, the API origin-domain strategy, the log-group mode, and output renames.
- `docs/how-to/agent-new-project-onboarding.md`, mirroring platform-ci's agent onboarding for Antigravity, Claude and Cursor.
- Tag `v0.1.0` and record the 40-char SHA in `docs/reference/` for consumers.

## Checkable Outcomes
1. `uv run spec-ops docs build` succeeds with zero broken links.
2. The README example compiles inside `npm test` (doc-snippet test).
3. The release SHA is recorded, and `npm pack --ignore-scripts` from that SHA includes `dist/index.js` and `dist/index.d.ts`.

## Acceptance Criteria

```gherkin
Scenario: A new project consumes platform-cdk from the documented release SHA
  Given the README example stack and the recorded v0.1.0 SHA
  When Dev installs with `npm ci --ignore-scripts` and runs `cdk synth`
  Then synthesis succeeds offline with zero lifecycle scripts executed
```

## Property Invariants
- n/a (documentation); the README snippet is compiled by the test suite.

## Mutation Testing Scope
- n/a

## Definition of Done
1. Checkable outcomes verified and evidence (PR links, `cdk diff` output, CI run) recorded in this task on integration.
2. `uv run spec-ops health` and `uv lock --check` pass in platform-cdk.
