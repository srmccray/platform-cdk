---
id: '0016'
title: Upstream spec-ops secret scanner false positive on npm lockfile SRI integrity
  hashes
status: Proposed
governing_adrs:
- ADR-0012
governing_prds:
- PRD-0005
governing_stories:
- US-0005
target_bc: core
---

# TASK-0016: Upstream spec-ops secret scanner false positive on npm lockfile SRI integrity hashes

## Summary
Orchestration failure logged per the SpecOps protocol. `spec-ops worktree finish` runs `health --security`, which diff-scans `main...HEAD` and flags npm `package-lock.json` `"integrity": "sha512-<base64>"` Subresource Integrity hashes as `High-Entropy Secret Literal` (base64 entropy exceeds the 4.2 quoted-token threshold). JSON cannot carry the inline `spec-ops: ignore-secret` pragma, so any task that adds an npm dependency cannot finish through `worktree finish`. The same heuristic flags CloudFormation logical IDs (e.g. `GitHubActionsDeployRoleDefaultPolicy3AC475A7`) in the committed golden consumer fixtures `tests/fixtures/consumers/*.template.json` (~100 lines, TASK-0002). Hit by TASK-0001 (`fast-check@4.11.0`), which was integrated through `spec-ops queue complete` after every other preflight stage passed manually.

## Proposed Fix (upstream `spec-ops`)
- Skip `"integrity": "sha(256|384|512)-..."` values (or `package-lock.json` / `npm-shrinkwrap.json` / `pnpm-lock.yaml` / `yarn.lock` paths) in `security/secrets/scanner.py`, or support a path allowlist under `[security]` in `specops.toml` (needed for `tests/fixtures/consumers/*.json`, whose values are CloudFormation identifiers, not credentials).

## Checkable Outcomes
1. Adding an exactly pinned npm devDependency on a task branch lets `spec-ops worktree finish` pass its security stage.
2. A real credential literal added to a `.ts` file is still detected.

## Definition of Done
1. Upstream fix released and pinned; this repository's next lockfile-changing task completes through `worktree finish`.
