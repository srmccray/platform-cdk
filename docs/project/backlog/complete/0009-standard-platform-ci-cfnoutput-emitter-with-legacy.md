---
id: 0009
title: Standard platform-ci CfnOutput emitter with legacy output aliases
status: Complete
dependencies:
- TASK-0005
- TASK-0008
governing_adrs:
- ADR-0009
- ADR-0015
governing_prds:
- PRD-0003
governing_stories:
- US-0003
target_bc: serverless_api
---

# TASK-0009: Standard platform-ci CfnOutput emitter with legacy output aliases

## Summary
Add `emitStandardOutputs(scope, { siteBucket, distribution, fn, repository, httpApi, domainName?, liveAlias?, legacyAliases?, extra? })` implementing the ADR-0015 output contract consumed by `platform-ci` `reusable-deploy-serverless.yml`:
- Standard keys: `SiteBucketName`, `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri`, `DomainUrl` (the custom domain, falling back to the CloudFront domain), `CloudFrontUrl`, `HttpApiEndpoint`.
- `legacyAliases: { bucket?: "PortalBucketName", domainUrl?: "CustomDomainUrl", httpApi?: "HttpApiUrl" }` renames keys. **Renaming an output is not a replacement, but it breaks `platform-ci` callers**, so identity-service keeps its legacy keys until its workflow inputs change.
- Optional extras that identity currently emits: `DistributionDomainName`, `LambdaAliasName`, `DeployRoleArn`, `PreflightRoleArn`.

## Checkable Outcomes
1. The default call emits exactly the 7 standard output keys.
2. With identity legacy aliases plus extras, the output key set equals the current `IdentityServiceStack` output set; the movie-ranking-v2 configuration equals its current 7 outputs.
3. The output key strings are exported as a frozen `STANDARD_OUTPUT_KEYS` constant for consumer and `platform-ci` contract tests.

## Acceptance Criteria

```gherkin
Scenario: Standard CfnOutputs satisfy the platform-ci deploy contract
  Given emitStandardOutputs called with default options
  When Dev synthesizes the template
  Then outputs SiteBucketName, DistributionId, LambdaFunctionName, EcrRepositoryUri, DomainUrl, CloudFrontUrl, and HttpApiEndpoint exist
  And legacy aliases PortalBucketName, CustomDomainUrl, and HttpApiUrl appear only when requested
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For any subset of legacy aliases, the output count stays 7 + |extras|, and each standard key appears either as itself or as its alias, never both.

## Mutation Testing Scope
- `src/serverless-api/outputs.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
