---
id: 0008
title: ARM64 container Lambda factory with image-asset or ECR code source live alias
  and grants
status: Complete
dependencies:
- TASK-0007
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0003
governing_stories:
- US-0003
target_bc: serverless_api
---

# TASK-0008: ARM64 container Lambda factory with image-asset or ECR code source live alias and grants

## Summary
Add `createContainerFunction(scope, props)` in `src/serverless-api/function.ts`, returning `{ fn, liveAlias }`:
- Code source is a discriminated union: `{ kind: "asset", directory, exclude? }` (identity: `fromImageAsset` + `Platform.LINUX_ARM64` + excludes) or `{ kind: "ecr", repository, tagOrDigest }` (movie: `fromEcr`, with `imageTagOrDigest` read from the context fallback by the consumer).
- Logging: `{ retention }` via `logRetention` (identity), or `{ logGroupId: "ApiLogGroup", retention, removalPolicy }` with an explicit `LogGroup` (movie). These synthesize different resources, so both are kept.
- `Architecture.ARM_64`, `Tracing.ACTIVE`, `memorySize` (512), `timeout` (identity 30s, movie 15s), optional `reservedConcurrentExecutions`, optional `currentVersionOptions.removalPolicy` (movie: `RETAIN`), and `environment`.
- Grants: SSM actions under `cleanSsmPrefix` (configurable action list; identity uses `GetParametersByPath`+`GetParameters`, movie uses `GetParameter`+`GetParametersByPath`); optional SES `SendEmail`/`SendRawEmail`; `repository.grantPull(fn)`.
- `Alias("live")` with logical ID `LiveAlias` on `fn.currentVersion`. The function logical ID defaults to `ApiFunction`.

## Checkable Outcomes
1. Both code sources synthesize `Architectures: [arm64]`, `PackageType: Image`, `TracingConfig.Mode: Active`, and no `VpcConfig`.
2. `LiveAlias` has `Name: live` and references the current `AWS::Lambda::Version`.
3. With identity and movie inputs, the function, version, alias, log group and role-policy resources match each consumer's current template (versions excepted where the asset hash legitimately differs).

## Acceptance Criteria

```gherkin
Scenario: ARM64 container Lambda synthesizes from an image asset or an ECR tag behind a live alias
  Given createContainerFunction called once with an image-asset code source and once with an ECR repository tagOrDigest source
  When Dev asserts each template with Template.fromStack
  Then each AWS::Lambda::Function uses arm64, PackageType Image, active tracing, and no VpcConfig
  And an AWS::Lambda::Alias named "live" with logical ID LiveAlias points at the current version
  And the function role can read SSM parameters only under the configured prefix
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For random SSM prefixes (with or without surrounding `/`), the policy resource is always `arn:aws:ssm:<region>:<account>:parameter/<clean>/*` and never contains `//`.

## Mutation Testing Scope
- `src/serverless-api/function.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
