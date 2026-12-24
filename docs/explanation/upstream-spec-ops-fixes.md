# Upstream spec-ops Fixes (TASK-0016, TASK-0017)

platform-cdk runs `spec-ops` as a uv tool. Upstream `tyevans/spec-ops` is read-only, so four defects that blocked or degraded `spec-ops worktree finish` here are fixed in the fork **[`srmccray/spec-ops`](https://github.com/srmccray/spec-ops)**. Its `main` is upstream `main` (`843006d`) plus these fixes. Install the tool from the fork, pinned by SHA ([#1](https://github.com/srmccray/spec-ops/pull/1) fixes, [#2](https://github.com/srmccray/spec-ops/pull/2) tests):

```bash
uv tool install --reinstall "git+https://github.com/srmccray/spec-ops.git@666aa1b5975a95ba790b61360351b08d69b26771"
```

To pick up upstream changes later, merge `tyevans/spec-ops` `main` into the fork. Offering these fixes upstream is a separate, owner-approved step; the description below is ready to paste.

## Fixes

| # | Defect | Fix | Tests |
|---|---|---|---|
| 1 | The secret scanner flags npm lockfile SRI values (`"integrity": "sha512-…"`) as `High-Entropy Secret Literal`, so any task adding an npm dependency fails the `worktree finish` security stage. | `is_sri_hash` skips well-formed `sha256/384/512-<base64>` digests of the exact digest length. Lockfiles are **not** excluded wholesale, because a `resolved` URL can embed a registry token. | `tests/test_secret_scan_allowlist_unit.py`, `…_properties.py` |
| 2 | Committed non-secret data (here: CloudFormation logical IDs in golden fixtures) cannot be allowlisted, and JSON cannot carry the inline pragma. | Opt-in `[security] secret_scan_exclude = ["glob", …]`, applied in `scan_worktree` (diff, staged, untracked, branch). The default is empty, so other repositories see no change. | same, plus a git-repo scenario showing an unlisted path is still flagged and a real credential on the same branch is still reported |
| 3 | `worktree finish` squash-commits with a hard-coded `feat(<id>): <title>`, dropping the branch's subject type, body and trailers (`SpecOps-Task`, `Co-Authored-By`). | `compose_squash_commit_message` keeps the first Conventional subject that names the task, keeps bodies, lists other commits, and takes the ordered union of trailers with exactly one `SpecOps-Task`. The auto-commit of uncommitted worktree changes uses `format_task_commit_message`. | `tests/test_squash_message_unit.py`, `…_properties.py` |
| 4 | Moving a task between `proposed/`, `refined/` and `complete/` leaves relative links to it (PRD "Implementing Backlog Tasks") broken. | `backlog/relink.py` rewrites links resolving to the old path at every move site (`refine_task`, `complete_task`, projection), and re-bases the moved file's own links if its depth changes. | `tests/test_backlog_relink_unit.py` |

platform-cdk opts into fix 2 with `secret_scan_exclude = ["tests/fixtures/consumers/*.template.json"]` in `specops.toml`. TypeScript lines that name logical IDs keep the inline `// spec-ops: ignore-secret (CloudFormation logical ID)` pragma.

## Upstream PR description (draft, for `tyevans/spec-ops`)

> **fix: secret-scan false positives and lossless `worktree finish` integration**
>
> - Skip npm/Subresource-Integrity digests in the entropy rules (lockfiles are still scanned).
> - Add opt-in `[security] secret_scan_exclude` globs for committed non-secret data.
> - `worktree finish` keeps the branch's commit subject, body and trailers in the squash commit (previously a hard-coded `feat(<id>): <title>`).
> - Rewrite relative links to task files when they move between backlog buckets.
>
> Each change has unit and Hypothesis property tests; the full suite passes. Found while adopting spec-ops in a TypeScript CDK repository.
