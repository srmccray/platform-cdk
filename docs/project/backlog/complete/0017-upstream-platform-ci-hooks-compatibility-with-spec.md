---
id: '0017'
title: Upstream platform-ci hooks compatibility with spec-ops worktree finish and
  TypeScript repos
status: Complete
dependencies:
- TASK-0012
governing_adrs:
- ADR-0011
governing_prds:
- PRD-0005
governing_stories:
- US-0005
target_bc: core
allows_dependencies: true
---

# TASK-0017: Upstream platform-ci hooks compatibility with spec-ops worktree finish and TypeScript repos

## Summary
Integrating a task through `spec-ops worktree finish` needs three manual repairs today (see `docs/explanation/ci-and-supply-chain.md`). Remove all three so `platform-ci hooks install` can be adopted:

1. **Trailers dropped (spec-ops):** `finish_human_worktree` squash-commits with a hard-coded `feat(<id>): <title>` and discards the branch's subject type, body and trailers (`SpecOps-Task`, `Co-Authored-By`). Fix: compose the squash message from the branch's own commits. Keep a Conventional subject, keep bodies, take the ordered union of trailers, and always include `SpecOps-Task: <id>`. Apply the same rule to the auto-commit of uncommitted worktree changes.
2. **PRD links break on every move (spec-ops):** task files move between `proposed/`, `refined/` and `complete/` (`refine_task`, `complete_task`, projection), but relative links to them in `docs/project/**` are never updated, so `platform-ci invariants` (links) fails on `main` after each integration. Fix: rewrite relative Markdown links that resolve to the old path whenever a task file moves.
3. **Hooks incompatible (platform-ci, srmccray-owned):**
   - The `commit-msg` gate rejects the integration commit, because the task moves to `complete/` in that same commit. Fix: also accept tasks that are in `backlog/refined/` at `HEAD`, which is the commit's parent tree.
   - `pre-push` hard-codes `ruff check src tests` / `mypy src` / `pytest`, but platform-cdk's `src/` is TypeScript. Fix: make the commands configurable via `[tool.platform_ci.hooks] pre_push = [...]`, keeping today's default.

## Checkable Outcomes
1. A task integrated with plain `spec-ops worktree finish` (no amend script) lands on `main` with its own subject, body, `SpecOps-Task` and `Co-Authored-By` trailers.
2. After that integration, `platform-ci invariants --all` passes on `main` with no manual PRD link edits.
3. `uv run platform-ci hooks install` succeeds in platform-cdk, and the commit-msg, pre-commit and pre-push hooks all pass during that integration.
4. spec-ops and platform-ci test suites pass on their respective changes.

## Acceptance Criteria

```gherkin
Scenario: worktree finish integrates a task without manual repairs
  Given platform-cdk with platform-ci hooks installed and a task branch whose commit carries a body and SpecOps-Task and Co-Authored-By trailers
  When Robin runs `spec-ops worktree finish` for the task
  Then main has one squash commit with the branch subject, body, and both trailers
  And every relative link to the task file in docs/project points at its complete/ location
  And the commit-msg, pre-commit, and pre-push hooks pass
```

## Property Invariants
- The composed squash message always contains exactly one `SpecOps-Task: <id>` trailer and preserves every distinct trailer from the branch commits, in first-seen order.
- Relinking is idempotent, and it changes only links that resolve to the moved file.
- The commit-msg gate accepts a task ID if and only if it is in `backlog/refined/` in the working tree or at `HEAD`.

## Mutation Testing Scope
- spec-ops `src/spec_ops/worker/commits.py` (squash message composition) and `src/spec_ops/backlog/relink.py` (new).
- platform-ci `src/platform_ci/specops_guard/graph_and_gate.py` (active-task resolution) and `src/platform_ci/scaffold/hooks.py` (configurable pre-push rendering).

## Definition of Done
1. The spec-ops fixes are merged to the fork `srmccray/spec-ops` (with TASK-0016), and the tool is reinstalled from that SHA.
2. The platform-ci change has landed on `srmccray/platform-ci` `main` through its own SpecOps task, and platform-cdk pins the new 40-char SHA in `pyproject.toml` and every workflow.
3. The `finish.sh` workaround is retired, and `docs/explanation/ci-and-supply-chain.md` is updated.
