# CI & Supply-Chain Gates (platform-cdk dogfoods platform-ci)

platform-cdk runs the same SHA-pinned `srmccray/platform-ci` gates as its consumers (TASK-0012, ADR-0004/0011/0014). The platform-ci revision is pinned once in `pyproject.toml` (`[tool.uv.sources]`) and in each workflow `uses:` reference; bump them together.

| Workflow | What runs |
|---|---|
| `ci.yml`: job **`CDK TypeScript, Dist & SpecOps Gate`** (the required status check; do not rename) | `actions/setup-toolchain`, `uv lock --check`, `platform-ci invariants --all`, `supply-chain`, `specops-guard --check-graph`, `specops-guard --verify-pr` on PRs, `npm ci --ignore-scripts`, `dependency-audit --cooldown-days 7` + `npm audit`, `npm run check:dist`, `npm test`, `uv run pytest` |
| `dependency-audit.yml` (weekly) | `reusable-dependency-audit.yml`: read-only `pip-audit` on the locked export and `npm audit` |
| `deploy-pages.yml` | `reusable-deploy-pages.yml`: `platform-ci build-docs` compiles `docs/` to HTML in `site/` before upload |

## Decisions

- **`require_prs_on_complete = false`**: tasks integrate through `spec-ops worktree finish` (a local squash-merge), not one pull request per task. Each squash commit on `main` carries a `SpecOps-Task: TASK-XXXX` trailer, which is the audit trail. Re-enable this if the project moves to one PR per task.
- **PRD task links** point at each task's current bucket. spec-ops (from the `srmccray/spec-ops` fork, see [Upstream spec-ops fixes](upstream-spec-ops-fixes.md)) rewrites them whenever a task moves, so `platform-ci invariants` (links) stays green after `worktree finish` without manual edits.
- **Hooks are installed** with `uv run platform-ci hooks install` (once per clone; `--check` reports drift). The hooks call the pinned platform-ci from the project venv:
  - `pre-commit` runs `invariants --all`, `supply-chain` and `specops-guard --check-graph`.
  - `commit-msg` runs `specops-guard --verify-commit-msg`. It accepts a `SpecOps-Task` that is Refined in the working tree *or at `HEAD`*, so the `worktree finish` squash commit, which moves its own task to `complete/`, passes.
  - `pre-push` runs `[tool.platform_ci.hooks] pre_push` from `pyproject.toml`: `uv lock --check`, `npm test`, `uv run pytest`. This replaces the Python-only `ruff`/`mypy` default, because `src/` is TypeScript.
- **Commit subjects name the task** (`fix(task-0017): …`). `worktree finish` keeps the first branch subject that names the task, along with its Conventional type, body and trailers. Otherwise it writes `feat(task-XXXX): <title>` and lists the branch commits as bullets in the body.

## Local equivalent

```bash
uv lock --check && uv run platform-ci invariants --all && uv run platform-ci supply-chain \
  && uv run platform-ci specops-guard --check-graph && npm run check:dist && npm test && uv run pytest
```
