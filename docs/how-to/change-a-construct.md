# How-To: Change or Add a Construct (Upstream-First)

Use this when a service needs something a factory cannot do yet: a new option, a new default, or a new construct. The change lands **here first**, gets a release SHA, and only then does the service bump its pin ([upgrade](upgrade-platform-cdk.md)). Never patch, wrap around, or copy construct code inside a service: the next consumer would not get the fix, and the duplication would drift.

This repository is managed by SpecOps. Read `AGENTS.md` (mirrored in the [operating manual](../operating-manual.md)) before starting; its rules are enforced by hooks and CI.

## 1. Decide whether it belongs here

| Belongs in platform-cdk | Stays in the service |
|---|---|
| Behavior that any serverless service in the polyrepo could want (a throttle shape, a new cached behavior, an alarm) | Service names, domains, SSM paths, alert addresses |
| Secure defaults and least-privilege scoping | One-off resources (a queue, a table, a third-party integration) |
| Options needed to reproduce an existing consumer's live resources (`ids`, legacy flags) | Composition: which factories a stack calls, and in what order |

When in doubt, add the resource in the service next to the factories. Move it here once a second service needs it.

## 2. Open a SpecOps task

On `main` (backlog edits are never made on feature branches, per ADR-0005):

```bash
uv run spec-ops task create --non-interactive --stage refined --title "<imperative title>" \
  --bc <oidc|domain|edge_routing|serverless_api|monitoring|core> --prd <PRD-000N> --story <US-000N> --adr ADR-0013
```

Then fill in the task: summary, Gherkin acceptance criteria (copied verbatim into a `tests_bdd/features/*.feature` scenario), property invariants and DoD. Commit it on `main` and start the worktree:

```bash
uv run spec-ops worktree start TASK-00NN && cd .worktrees/task-00nn
ln -s ../../node_modules node_modules   # share the main checkout's install
```

## 3. Design the change compatibly

Logical IDs and physical names are a public contract ([architecture](../explanation/architecture.md#what-counts-as-a-breaking-change)).

- **New option:** make it optional, with a default that reproduces today's template byte-for-byte for every existing caller.
- **New resource in an existing factory:** opt-in only. An unconditional new resource shows up as `[+]` in every consumer's next diff, so it needs release notes and a consumer task.
- **New default** (for example a stricter policy): a breaking change for consumers. Gate it behind an option, or document the exact additive diff in the release notes.
- **Changing an existing construct ID:** effectively never. If unavoidable, keep the old ID available through `ids` and document the override consumers must pass.
- **New export:** export it from the module's `index.ts` (so `src/index.ts` re-exports it) and document it in [constructs](../reference/constructs.md). `npm test` fails if any export is undocumented.

## 4. Test it through the public frontdoor

Tests import from `../src` and assert synthesized templates (ADR-0003, ADR-0009, ADR-0016):

| Test | Where | Required when |
|---|---|---|
| Template assertions (`Template.fromStack`) | `tests/<module>.test.ts` | Always |
| Property tests (`fast-check`) | Same file | Pure helpers (names, parsing, statement builders) |
| cdk-nag `AwsSolutionsChecks` | `tests/nag-suite.test.ts` | New resources or IAM; every suppression needs a written reason |
| Consumer logical-ID parity | `tests/parity/*.test.ts` against `tests/fixtures/consumers/` | Always; it must keep passing unchanged |
| BDD scenario binding | `tests_bdd/features/*.feature`, with each scenario named exactly as a `node:test` `it(...)` | The task's acceptance criteria |

If a consumer intentionally changes, regenerate its golden fixture from its live `infra/` with `node scripts/regen-consumer-fixtures.mjs ~/Projects`, and review the fixture diff in the PR.

## 5. Build `dist/` and run every gate

```bash
npm run build && git add dist    # consumers install dist/ with --ignore-scripts; it must be committed
npm test && npm run check:dist
uv run pytest && uv lock --check
uv run spec-ops health && uv run platform-ci invariants --all && uv run platform-ci supply-chain
```

Commit with a conventional subject that names the task (for example `feat(task-00nn): …`) and the `SpecOps-Task: TASK-00NN` trailer, then integrate:

```bash
cd ../.. && uv run spec-ops worktree finish --task-id TASK-00NN && git push origin main
```

## 6. Cut a release

Consumers can pin any commit, but they should pin a **recorded** one.

1. On `main`, bump `PLATFORM_CDK_VERSION` in `src/index.ts` (semver: patch for fixes, minor for compatible additions, major for anything that changes a consumer's template without opt-in), then rebuild `dist/` and commit.
2. Tag that commit as `vX.Y.Z`. Tags are labels for humans; consumers pin the SHA.
3. Add a row to [releases](../reference/releases.md) with the full SHA and contents, including the **consumer impact** (no-op, additive with the exact resources, or breaking with the `ids` override). Point `tests_bdd/test_release_consumption.py` at the new row so `uv run pytest` installs and synthesizes the newest release from its SHA.
4. Open a consumer task in each affected service's own backlog to bump the pin ([upgrade](upgrade-platform-cdk.md)).

## 7. Update the docs in the same change

- [Constructs](../reference/constructs.md) for any new or changed export, prop or default.
- [Naming and outputs](../reference/naming-and-outputs.md) if a physical name or output key changes.
- The playbook's decision table if the change opens a new use case.

`npm test` guards exports, links and the compiled examples, but prose accuracy is the author's job.
