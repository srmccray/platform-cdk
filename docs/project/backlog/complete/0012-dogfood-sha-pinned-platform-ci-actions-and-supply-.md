---
id: '0012'
title: Dogfood SHA-pinned platform-ci actions and supply-chain gates in platform-cdk
  CI
status: Complete
dependencies:
- TASK-0001
governing_adrs:
- ADR-0004
- ADR-0011
- ADR-0014
governing_prds:
- PRD-0005
governing_stories:
- US-0005
target_bc: core
allows_dependencies: true
---

# TASK-0012: Dogfood SHA-pinned platform-ci actions and supply-chain gates in platform-cdk CI

## Summary
Replace the hand-rolled steps in `.github/workflows/ci.yml` with the SHA-pinned `srmccray/platform-ci@<40-char-sha>` composite actions and CLI gates that movie-ranking-v2 and identity-service already use (platform-ci ADR-0013/0014):
- `actions/setup-toolchain` (uv + Python + Node), `platform-ci supply-chain` (Action SHAs, exact npm pins, zero floating refs), and `platform-ci dependency-audit --cooldown-days 7`, plus a scheduled `reusable-dependency-audit.yml` caller.
- `platform-ci invariants` and `specops-guard` (`SpecOps-Task` commit trailer gate), with worktree-safe hooks via `platform-ci hooks install`.
- Keep `npm run check:dist` and `npm test` as explicit steps, and keep the job name stable for branch protection.

## Checkable Outcomes
1. `ci.yml` references no unpinned action, and `uv run platform-ci supply-chain` exits 0 locally.
2. A commit without a `SpecOps-Task` trailer on a task branch fails `specops-guard`.
3. CI on `main` passes end to end with the same required status-check name.

## Acceptance Criteria

```gherkin
Scenario: platform-cdk CI dogfoods SHA-pinned platform-ci gates
  Given ci.yml calls srmccray/platform-ci composite actions pinned by 40-char SHA
  When a pull request runs CI
  Then supply-chain, dependency-audit, invariants, check:dist, npm test, and pytest gates all run and pass
```

## Property Invariants
- n/a (workflow wiring); verified by `platform-ci supply-chain` and a CI run.

## Mutation Testing Scope
- n/a

## Definition of Done
1. Checkable outcomes verified and evidence (PR links, `cdk diff` output, CI run) recorded in this task on integration.
2. `uv run spec-ops health` and `uv lock --check` pass in platform-cdk.
