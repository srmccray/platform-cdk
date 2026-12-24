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

## Completion Evidence
- **identity-service PRs:** [#47](https://github.com/srmccray/identity-service/pull/47) refine (ADR-0024, PRD-0011, US-0034, TASK-0078), [#48](https://github.com/srmccray/identity-service/pull/48) swap, [#49](https://github.com/srmccray/identity-service/pull/49) close. All merged and deployed through `deploy.yml`.
- **Outcome 1 (swap):**
  - Synth was identical before and after, ignoring `Metadata`, for `prod` (46 resources, including the Docker image asset hash), `staging` (43), and with every optional input set.
  - Live `cdk diff IdentityServiceStack` reported *no differences*: 0 `requires replacement`, 0 `[-]`. `aws-preflight --fail-on-replacement` passed locally and in CI (`pr-aws-preflight`).
  - The deploy produced 30 `UPDATE_COMPLETE` events and no creates or deletes. The stack is `UPDATE_COMPLETE`. No additive change was needed: `PortalBucket` and the alarm topic keep `enforceSSL: false`, and enabling it is a follow-up under identity ADR-0024.
- **Outcome 2:** after the swap deploy and again after the close-PR deploy, `platform-ci smoke-check --base-url https://auth.stephenmccray.com --check-db --check-oidc` passed: OIDC discovery, JWKS, `/healthz?check_db=true` and the portal, all HTTP 200.
- **Outcome 3:** `infra/lib/` now holds only `identity-service-stack.ts`, which keeps the composition plus `AUTH_ROUTE_THROTTLES` and `SPA_REWRITE_CODE`. `infra/lib/{deploy-role,domain,edge-routing,monitoring}.ts` were deleted. The cutover notes are recorded in `docs/how-to/migrate-existing-service.md`.
