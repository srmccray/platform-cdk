# Project Management as Code (PMaC)

platform-cdk, like every repository in the `srmccray` polyrepo, uses **SpecOps** to keep its specifications, architecture decisions and acceptance criteria in git next to the code (ADR-0001). For an agent, this means the reason for any construct is traceable from the commit to its task, story, PRD and ADR.

## Where things live

| Path | Contents |
|---|---|
| `docs/project/product/` | PRDs: who a capability is for and its checkable outcomes |
| `docs/project/user_stories/` | Stories with Gherkin acceptance criteria |
| `docs/project/adrs/` | Architecture decisions (ADR-0013 factories, ADR-0014 committed `dist/`, ADR-0015 OIDC stack and output contract, ADR-0016 test toolchain) |
| `docs/project/backlog/{proposed,refined,complete}/` | Tasks; `PRIORITY.md` is the execution order, `ROADMAP.md` the milestones |
| `tests_bdd/features/` | Gherkin scenarios copied verbatim from the specs and bound to `node:test` tests of the same name |

## Rules that affect contributors

1. **Decentralized per repository.** platform-cdk's backlog covers only platform-cdk. A consumer change (bumping a pin, adopting a new option) is a task in that consumer's own backlog. Repositories coordinate through SHAs, not shared backlog files.
2. **Backlog isolation (ADR-0005).** Feature branches and `.worktrees/task-*` never edit `docs/project/backlog/`. Tasks are refined on `main`, and `spec-ops worktree finish` moves them to `complete/` when it integrates.
3. **Traceability.** Every executable scenario must appear verbatim in a spec (`tests_bdd/test_feature_provenance.py`). Commits carry a `SpecOps-Task: TASK-XXXX` trailer. `platform-ci specops-guard --check-graph` and `spec-ops trace --verify` check the graph.
4. **Anti-rot.** Files stay under 500 lines (warning at 400, ADR-0002). Tests go through public frontdoors only (ADR-0003).

Start with `AGENTS.md` (mirrored in the [operating manual](../operating-manual.md)) and [change a construct](../how-to/change-a-construct.md) for the full workflow.
