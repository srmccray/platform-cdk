---
id: '0017'
title: Upstream platform-ci hooks compatibility with spec-ops worktree finish and
  TypeScript repos
status: Proposed
dependencies:
- TASK-0012
governing_adrs:
- ADR-0011
governing_prds:
- PRD-0005
governing_stories:
- US-0005
target_bc: core
---

# TASK-0017: Upstream platform-ci hooks compatibility with spec-ops worktree finish and TypeScript repos

## Summary
`platform-ci hooks install` (pinned 75d26c0) cannot be adopted in platform-cdk:
- **commit-msg** requires every commit's `SpecOps-Task` trailer to reference a task still in `backlog/refined/`. `spec-ops worktree finish` writes its squash commit on `main` without the trailer and moves the task to `complete/`, so both that commit and a trailer-restoring amend are rejected.
- **pre-push** runs `ruff check src tests`, `mypy src`, and `pytest`, assuming a Python `src/`; platform-cdk's `src/` is TypeScript.

Propose upstream in platform-ci: skip the commit-msg active-task check on `main`/integration commits (or accept tasks in `complete/` named by the same commit), and make pre-push commands configurable via `[tool.platform_ci.hooks]`. Also ask spec-ops `worktree finish` to preserve commit trailers in its squash message (see TASK-0016 for the related scanner issue).

## Checkable Outcomes
1. An upstream platform-ci issue or PR exists describing both incompatibilities.
2. After a fixed release is pinned, `uv run platform-ci hooks install` succeeds and `spec-ops worktree finish` integrates a task without manual amends.
