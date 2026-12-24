# CI & Supply-Chain Gates (platform-cdk dogfoods platform-ci)

platform-cdk runs the same SHA-pinned `srmccray/platform-ci` gates as its consumers (TASK-0012, ADR-0004/0011/0014). The platform-ci revision is pinned once in `pyproject.toml` (`[tool.uv.sources]`) and in each workflow `uses:` reference; bump them together.

| Workflow | What runs |
|---|---|
| `ci.yml`: job **`CDK TypeScript, Dist & SpecOps Gate`** (the required status check; do not rename) | `actions/setup-toolchain`, `uv lock --check`, `platform-ci invariants --all`, `supply-chain`, `specops-guard --check-graph`, `specops-guard --verify-pr` on PRs, `npm ci --ignore-scripts`, `dependency-audit --cooldown-days 7` + `npm audit`, `npm run check:dist`, `npm test`, `uv run pytest` |
| `dependency-audit.yml` (weekly) | `reusable-dependency-audit.yml`: read-only `pip-audit` on the locked export and `npm audit` |
| `deploy-pages.yml` | `reusable-deploy-pages.yml`: `platform-ci build-docs` compiles `docs/` to HTML in `site/` before upload |

## Decisions

- **`require_prs_on_complete = false`**: tasks integrate through `spec-ops worktree finish` (a local squash-merge), not one pull request per task. Each squash commit on `main` carries a `SpecOps-Task: TASK-XXXX` trailer, which is the audit trail. Re-enable this if the project moves to one PR per task.
- **PRD task links** point at the bucket each task will occupy on `main`. `platform-ci invariants` (links) fails on `main` if a task moves without its PRD link moving too; fix the link in the integrating change.
- **Hooks are not installed** (`platform-ci hooks install`, at the pinned revision). Its `commit-msg` gate requires every commit's trailer to name a task still in `backlog/refined/`, which rejects the squash commit `spec-ops worktree finish` writes on `main` (that step also moves the task to `complete/`). Its `pre-push` hook runs `mypy src` / `ruff check src tests`, which assume a Python `src/`. The trailer gate is enforced per pull request in CI (`specops-guard --verify-pr`); locally, `worktree finish` preflight runs the same checks. Tracked upstream as a follow-up task.

## Local equivalent

```bash
uv lock --check && uv run platform-ci invariants --all && uv run platform-ci supply-chain \
  && uv run platform-ci specops-guard --check-graph && npm run check:dist && npm test && uv run pytest
```
