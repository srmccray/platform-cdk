---
id: '0011'
title: cdk-nag compliance suite consumer-equivalent logical-ID parity fixtures and
  dist drift gate
status: Proposed
dependencies:
- TASK-0003
- TASK-0006
- TASK-0009
- TASK-0010
governing_adrs:
- ADR-0009
- ADR-0013
- ADR-0014
governing_prds:
- PRD-0005
governing_stories:
- US-0005
target_bc: serverless_api
---

# TASK-0011: cdk-nag compliance suite consumer-equivalent logical-ID parity fixtures and dist drift gate

## Summary
Harden the migration gates required by PRD-0005 before any consumer pins a SHA:
- `tests/parity/identity-service.test.ts` and `tests/parity/movie-ranking-v2.test.ts` build consumer-equivalent stacks **only from public exports** and assert every logical ID and output key in `docs/explanation/cdk-extraction-and-logical-id-map.md`. Golden fixtures are the consumers' current `cdk synth` JSON (resource types, properties and DependsOn, with asset hashes normalized), committed under `tests/fixtures/` with a regeneration script and documented provenance (consumer SHA).
- A `cdk-nag` suite applies `AwsSolutionsChecks` to every exported construct, with `NagSuppressions` reasons for intentional patterns (CloudFront default certificate, managed Lambda role, `IAM5` resource-pattern wildcards, no S3 access logs at the `<$2/month` target).
- `check:dist` negative test: a pytest-bdd scenario copies the repo to a temp dir, mutates `src/`, and asserts `npm run check:dist` exits non-zero (blackbox; nothing in the real worktree is touched).

## Checkable Outcomes
1. The logical-ID parity suite passes 100% for both consumer fixtures.
2. `cdk-nag` reports 0 unsuppressed `AwsSolutions-*` errors, and every suppression has a reason.
3. `check:dist` exits 0 on a clean tree and non-zero after an un-rebuilt `src/` change.

## Acceptance Criteria

```gherkin
Scenario: Consumer-equivalent stacks preserve every critical logical ID and output key
  Given fixture stacks equivalent to IdentityServiceStack and MovieRankingV2Stack built only from platform-cdk exports
  When Robin runs `npm test`
  Then every logical ID and output key in docs/explanation/cdk-extraction-and-logical-id-map.md is present in the synthesized templates
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): Template normalization (asset-hash and token stripping) is idempotent and never drops a logical ID.

## Mutation Testing Scope
- `tests/support/normalize.ts` (exercised as a public test utility)

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
