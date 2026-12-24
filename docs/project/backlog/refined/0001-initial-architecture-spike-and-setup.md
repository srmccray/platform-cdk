---
id: '0001'
title: Initial Architecture Spike and System Foundation
status: Refined
created: 2026-09-29
target_bc: core
dependencies: []
governing_prds:
- PRD-0003
- PRD-0005
governing_stories:
- US-0005
governing_adrs:
- ADR-0001
- ADR-0002
- ADR-0003
- ADR-0006
- ADR-0007
- ADR-0009
- ADR-0013
- ADR-0014
---

# TASK-0001: Initial Architecture Spike and System Foundation

## Summary
SPIKE: settle the TypeScript test, property and mutation toolchain, and establish the shared `src/core/` kernel every bounded context depends on, so tasks 0002 to 0010 can run in parallel worktrees without merge conflicts.
- **Test runner**: replace the single `ts-node tests/smoke.test.ts` script with a `node:test` runner via `ts-node` (or `tsx`, if pinned exactly) that discovers `tests/**/*.test.ts`. Each bounded context gets its own test file, so parallel branches do not touch a shared file.
- **Property testing**: decide between `fast-check` (exact pin, `.npmrc` `save-exact`) and pure parameterized matrices. Record the decision in a new ADR if a dependency is added.
- **Mutation testing**: evaluate StrykerJS (`@stryker-mutator/core` + typescript-checker) against the `>= 80%` target in CLAUDE.md, or record a scoped exemption ADR.
- **Shared kernel** (`src/core/`): `resolveStage(stage?) -> { stage, nameSuffix }` (`"prod"` gives `""`, others give `-<stage>`, trimmed and lowercased, empty defaults to prod), `cleanSsmPrefix(prefix)` (strips leading and trailing `/`), and a typed `LogicalIdOverrides<K>` helper. Both consumers currently duplicate these inline.
- **Test helpers** (`tests/support/`): `synth(stackFactory)` returning a `Template`, and `withNag(stack)` applying `AwsSolutionsChecks` and collecting unsuppressed errors.
- **BDD bridge**: a `tests_bdd/` pytest-bdd harness that binds story `.feature` scenarios to the public `npm test -- --test-name-pattern` frontdoor (ADR-0006). No Python imports of TS internals.
- Register a `core` component (`src/core`) in `specops.toml` `[architecture].components`, and add the new layout to `docs/explanation/cdk-extraction-and-logical-id-map.md`.

## Checkable Outcomes
1. `npm test` discovers and runs every `tests/**/*.test.ts` file; a deliberately failing assertion makes it exit non-zero.
2. `resolveStage` and `cleanSsmPrefix` are exported from `src/index.ts`, and their outputs match `identity-service` and `movie-ranking-v2` for `prod`, `dev`, `" Staging "`, `""` and `undefined`.
3. The test-tooling decisions (property lib, mutation tool or exemption) are recorded in an ADR and `uv run spec-ops adr` lists it.

## Acceptance Criteria

```gherkin
Scenario: Test harness and shared kernel initialize cleanly
  Given a fresh clone with `npm ci --ignore-scripts` and `uv sync --locked`
  When Dev runs `npm test` and `uv run pytest`
  Then both exit 0, run the per-context test files, and resolveStage("dev") yields nameSuffix "-dev"
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): `resolveStage` is idempotent and `nameSuffix` is `""` if and only if the normalized stage is `prod`. `cleanSsmPrefix` output never starts or ends with `/` and is idempotent.

## Mutation Testing Scope
- `src/core/**`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
