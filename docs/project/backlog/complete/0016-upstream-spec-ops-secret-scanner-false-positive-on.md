---
id: '0016'
title: Upstream spec-ops secret scanner false positive on npm lockfile SRI integrity
  hashes
status: Complete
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
`spec-ops health --security` (run by `worktree finish` preflight) flags two classes of non-secret values in platform-cdk diffs as `High-Entropy Secret Literal`:
- npm Subresource Integrity values (`"integrity": "sha512-<base64>"`) in `package-lock.json`. These are public content hashes, so any task adding an npm dependency fails the security stage.
- CloudFormation logical IDs (`GitHubActionsDeployRoleDefaultPolicy3AC475A7`) in the committed golden fixtures `tests/fixtures/consumers/*.template.json`. JSON cannot carry the inline `spec-ops: ignore-secret` pragma.

Fix it in spec-ops. Upstream `tyevans/spec-ops` is read-only, so the fix ships from the fork **`srmccray/spec-ops`**: a PR into the fork's `main`, which is based on upstream `main` `843006d`. The spec-ops uv tool is installed from the fork pinned to the 40-char merge SHA. Offering the change upstream is a separate, owner-approved step.

1. **SRI values are never secrets:** skip tokens matching `^sha(256|384|512)-[A-Za-z0-9+/]+={0,2}$`. Lockfiles are *not* excluded wholesale; a `resolved` URL can embed a registry token and must still be scanned.
2. **Opt-in path allowlist:** `[security] secret_scan_exclude = ["glob", ...]` in `specops.toml`, applied to diff, staged and untracked scanning. The default is empty, so behavior is unchanged for every other repository.
3. platform-cdk sets `secret_scan_exclude = ["tests/fixtures/consumers/*.template.json"]`. TypeScript lines keep using the inline pragma.

## Checkable Outcomes
1. An exactly pinned npm devDependency added on a task branch passes the `worktree finish` security stage.
2. A fixture-only diff under `tests/fixtures/consumers/` passes; the same values in an unlisted path are still flagged.
3. A real credential literal (e.g. an AWS secret key or a high-entropy assignment) in a `.ts` file or in `package-lock.json` is still detected.
4. spec-ops' own test suite passes on the fix branch, with new unit and property tests for both rules.

## Acceptance Criteria

```gherkin
Scenario: Lockfile integrity hashes and allowlisted fixtures do not block worktree finish
  Given a task branch that adds an exactly pinned npm devDependency and a CloudFormation fixture under tests/fixtures/consumers/
  When Robin runs `spec-ops health --security` against the branch diff
  Then no High-Entropy Secret Literal is reported for the SRI integrity values or the allowlisted fixture
  And a real credential literal added to a TypeScript file on the same branch is still reported
```

## Property Invariants
- For any base64 payload of SHA-256/384/512 length, the `sha<n>-<payload>` SRI token never yields a violation, while the same payload outside the SRI form is still evaluated by the entropy rules.
- Exclusion globs only remove violations: a scan with exclusions is a subset of the same scan without them, and an empty exclusion list leaves results unchanged.

## Mutation Testing Scope
- spec-ops `src/spec_ops/security/secrets/allowlist.py` (new) and the SRI guard in `src/spec_ops/security/secrets/scanner.py`.

## Definition of Done
1. The fix is merged to `srmccray/spec-ops` `main` with its tests, and the spec-ops tool is installed from that SHA (`uv tool install --reinstall git+https://github.com/srmccray/spec-ops.git@<sha>`).
2. The platform-cdk `specops.toml` allowlist has landed on `main`, and the upstream PR text is prepared in `docs/explanation/`.
3. `uv run spec-ops health`, `uv run pytest`, and `uv lock --check` pass in platform-cdk.

## Completion Evidence
- **spec-ops fork:** [srmccray/spec-ops#1](https://github.com/srmccray/spec-ops/pull/1) (fixes) and [#2](https://github.com/srmccray/spec-ops/pull/2) (tests for `branch_commit_messages`), merged. The tool is installed from `git+https://github.com/srmccray/spec-ops.git@666aa1b5975a95ba790b61360351b08d69b26771`.
- **spec-ops suite:** 2733 passed, 3 failed. The same 3 fail on unmodified upstream `843006d` on this machine (two network-isolation sandbox scenarios and one signed-commit attestation scenario). `lint-imports`: 1 kept, 0 broken.
- **Mutation (new spec-ops code):** 232/272 killed (85%). The 2 survivors in `branch_commit_messages` rewrite `"git"` to `"GIT"`, which is equivalent on case-insensitive macOS.
- **Outcome probe** against the installed build (`scan_worktree`, staged):
  - An npm `integrity: sha512-…` lockfile entry was not flagged.
  - `tests/fixtures/consumers/*.template.json` was not flagged.
  - The same template outside the allowlist was flagged.
  - A fake `aws_secret_access_key` was flagged.
- **Integration:** `73d0c22` via plain `spec-ops worktree finish`. The squash kept the branch subject, body, and `SpecOps-Task`/`Co-Authored-By` trailers, so `finish.sh` was not needed.
