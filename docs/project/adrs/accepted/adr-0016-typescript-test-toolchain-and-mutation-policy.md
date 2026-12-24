# ADR-0016: TypeScript Test Toolchain, BDD Bridge, and Mutation-Testing Policy

## Status
Accepted

## Date
2026-12-23

## Context
`platform-cdk` ships TypeScript CDK constructs but its SpecOps constitution (ADR-0006, ADR-0009) was written for Python tooling (`pytest-bdd`, Hypothesis, mutmut). TASK-0001 had to settle how TypeScript constructs are tested, how Gherkin scenarios execute, and how the `>= 80%` mutation target applies, before tasks 0002–0010 can run in parallel worktrees.

## Decision
1. **Runner**: the built-in `node:test` runner via `ts-node/register/transpile-only` discovers `tests/**/*.test.ts` (`npm run test:ts`). Each bounded context owns its own test file so parallel branches never edit a shared file. `npm test` = `typecheck` + `test:ts`.
2. **Property testing**: `fast-check` (exact pin, release-age cooldown honored) is the TypeScript analogue of Hypothesis `@given` for ADR-0009 property invariants.
3. **BDD bridge**: `tests_bdd/` binds each `.feature` scenario by exact title to a `node:test` test of the same name. pytest runs the public `npm run test:tap` frontdoor once per session and asserts the bound test passed; a provenance test requires every scenario title to exist verbatim in `docs/project/`.
4. **Mutation testing**: StrykerJS is **not** adopted now. CDK constructs are declarative configuration whose oracle is the synthesized template; logical-ID golden parity fixtures (TASK-0011) and property tests on pure helpers provide stronger fault detection per cost than mutating property literals, and Stryker would add ~100 transitive devDependencies to the supply-chain surface (ADR-0011). Task "Mutation Testing Scope" sections are satisfied by exhaustive assertions on the listed modules. Revisit if a pure-logic module grows beyond simple mapping helpers.
5. **Test support**: `tests/support/synth.ts` provides `synth()` and `synthWithNag()` (cdk-nag `AwsSolutionsChecks` collecting unsuppressed errors) over public factories only (ADR-0003).

## Consequences
- **Positive**: Zero-dependency runner, one source of truth for scenario text, and fast parallel-safe tests.
- **Negative**: Gherkin steps are bound at scenario granularity rather than step-by-step; the TypeScript test body must implement every step it claims.
