# Contributing to platform-cdk Documentation

The main readers of these docs are **AI coding agents working in other polyrepo services**. They arrive with a task ("add infra for my-service", "bump platform-cdk"), read a few pages, and act. Write for that reader:

- **Lead with the action.** Commands come first and are copy-pasteable, with placeholders in `<angle-brackets>` or as `MyService` / `my-service`.
- **State the rule, then the reason, in one place.** Agents follow constraints more reliably when the reason is next to the rule (see the playbook's guardrails table).
- **Prefer tables** for decisions, props, names and symptom → fix.
- **Never publish real identifiers.** Write `<account>`, `<zone>`, `<DeployRoleArn>`. Account ids, zone ids and role ARNs never go in docs.
- **Link instead of duplicating.** CI, hooks and the deploy workflow belong to platform-ci; link to its docs.

## Diataxis layout

| Quadrant | Directory | Pages |
|---|---|---|
| Tutorial (learning) | `docs/tutorials/` | Build and synthesize a first stack, offline |
| How-to (tasks) | `docs/how-to/` | Agent playbook, bootstrap, upgrade, migrate, change a construct |
| Reference (facts) | `docs/reference/` | Constructs, naming and outputs, releases, SpecOps CLI |
| Explanation (why) | `docs/explanation/` | Architecture, logical-ID map, CI and supply chain, PMaC |

The root `README.md` is the landing page on GitHub, and `docs/index.md` is the landing page of the [Pages site](https://srmccray.github.io/platform-cdk/). Keep their maps in sync when adding a page. `docs/operating-manual.md` mirrors `AGENTS.md` and is maintained by `spec-ops constitution sync`; don't edit it by hand. `docs/project/` is the SpecOps graph, not consumer documentation.

## Drift gates (run by `npm test`)

| Gate | Fails when |
|---|---|
| `Every public export is documented in the construct reference` | A symbol exported from `src/index.ts` does not appear in an inline code span in `docs/reference/constructs.md` |
| `Every relative link in the consumer docs resolves` | A relative link in `README.md` or `docs/` (outside `docs/project/`) points at a missing file. Anchors and external URLs are not checked |
| `Compiled docs examples type-check and synthesize cleanly` | A fenced block opened with ```` ```ts compiled-example:<name> ```` fails strict type-checking or has unsuppressed cdk-nag errors. The set of names is pinned in `tests/docs.test.ts` |
| README example (`tests/readme.test.ts`) | The `readme-example` block stops compiling, synthesizing, or emitting the standard outputs |

To add a compiled example, open a fence with ```` ```ts compiled-example:<name> ```` around a complete `bin/app.ts`-style program (it must create `const app = new cdk.App()` and import from `"@srmccray/platform-cdk"`), and add its name to the expected list in `tests/docs.test.ts`.

## Checks before committing docs

```bash
npm test                                         # drift gates + everything else
uv run pytest                                    # BDD bindings and provenance
uv run spec-ops health                           # file length (warn >= 400 lines)
uv run platform-ci build-docs --docs-dir docs --out "$(mktemp -d)"   # renders the Pages site
```

The Pages build (`platform-ci build-docs`) renders Markdown tables and code but **not Mermaid**: use Mermaid only in `README.md` (GitHub renders it) and plain-text diagrams in `docs/`.
