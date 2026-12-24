---
id: '0015'
title: Execute identity-service zero-replacement cutover onto SHA-pinned platform-cdk
status: Complete
dependencies:
- TASK-0014
governing_adrs:
- ADR-0013
- ADR-0014
- ADR-0015
governing_prds:
- PRD-0005
governing_stories:
- US-0006
target_bc: serverless_api
---

# TASK-0015: Execute identity-service zero-replacement cutover onto SHA-pinned platform-cdk

## Summary
Cut over `srmccray/identity-service` after TASK-0014 succeeds:
- Use inline `createGitHubDeployRole`/`createGitHubPreflightRole` on the stack scope (preserving `GitHubActionsDeployRole`/`GitHubActionsPreflightRole`), and `createEdgeRouting` with `ids` (`Distribution`, `LambdaIntegration`, `PortalOAC`), `default-integration` routes, the `execute-api` origin, `AUTH_ROUTE_THROTTLES` and the `/.well-known/*` cached behavior.
- `createSiteBucket({ bucketLogicalId: "PortalBucket", enforceSSL: <decision from TASK-0007> })`, `createContainerFunction` with the `asset` source and `logRetention` mode plus the SES grant, `ApiMonitoring` id `Monitoring`, and `emitStandardOutputs` with legacy aliases and extras.
- Zero replacements and zero deletions via `platform-ci aws-preflight --fail-on-replacement`. After the deploy, OIDC discovery, JWKS and `/healthz` smoke checks pass, and all 3 required branch-protection checks stay green.

## Checkable Outcomes
1. `cdk diff` on `IdentityServiceStack` reports 0 replacements and 0 deletions; any additive change (e.g. the SSL bucket policy) is explicitly approved in the PR.
2. Live OIDC/JWKS smoke checks pass after the deploy.
3. identity-service `infra/lib/` keeps only the stack composition and service-specific constants.

## Acceptance Criteria

```gherkin
Scenario: identity-service cutover shows zero replacements in cdk diff
  Given the movie-ranking-v2 cutover has deployed successfully
  When Ops swaps identity-service/infra/lib/*.ts for platform-cdk exports with identity-service ids overrides
  Then cdk diff reports zero replacements and zero deletions, and OIDC/JWKS smoke checks pass after deploy
```

## Property Invariants
- n/a (cross-repo execution); verified by `cdk diff` and live smoke checks.

## Mutation Testing Scope
- n/a

## Definition of Done
1. Checkable outcomes verified and evidence (PR links, `cdk diff` output, CI run) recorded in this task on integration.
2. `uv run spec-ops health` and `uv lock --check` pass in platform-cdk.
