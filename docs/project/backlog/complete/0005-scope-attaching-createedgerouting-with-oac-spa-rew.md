---
id: '0005'
title: Scope-attaching createEdgeRouting with OAC SPA rewrite uncached API paths and
  ids overrides
status: Complete
dependencies:
- TASK-0004
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0002
governing_stories:
- US-0002
target_bc: edge_routing
---

# TASK-0005: Scope-attaching createEdgeRouting with OAC SPA rewrite uncached API paths and ids overrides

## Summary
Implement the scope-attaching `createEdgeRouting(scope: cdk.Stack, props)` and `SPA_REWRITE_CODE` in `src/edge-routing/` (ADR-0013). It must reproduce **both** consumers' current templates:
- **Default IDs** (Project #3 and movie-ranking-v2): `HttpApi`, `ApiLambdaIntegration`, `SiteDistribution`, `SpaRewriteFunction`, implicit OAC. An `ids` override bag takes `httpApiId`, `integrationId`, `distributionId`, `explicitOacId` (when set, creates `S3OriginAccessControl` with `SIGV4_ALWAYS`) and `spaRewriteFunctionId`.
- **Route mode**: `routes: "default-integration"` (identity-service uses `defaultIntegration` on the `HttpApi`) or an explicit route list (movie-ranking-v2: `ANY /api/{proxy+}` and `GET /healthz`).
- **API origin domain**: `apiOriginDomain: "fn-split"` (movie-ranking-v2, `Fn.select(2, Fn.split("/", apiEndpoint))` with `HTTPS_ONLY`) or `"execute-api"` (identity-service, `${httpApiId}.execute-api.${region}.amazonaws.com`). A token change here is an in-place distribution update, but parity requires an exact match.
- `uncachedPathPatterns` → `CACHING_DISABLED` + `ALL_VIEWER_EXCEPT_HOST_HEADER` + `ALLOW_ALL` behaviors; the default behavior uses `CACHING_OPTIMIZED`, `REDIRECT_TO_HTTPS` and the viewer-request SPA rewrite.
- `apiName` comes from `serviceName` + `nameSuffix`. Integrates the TASK-0004 domain helpers.

## Checkable Outcomes
1. When `domainName` is omitted, the default call synthesizes the resources in US-0002 scenario 1 and 0 ACM/Route53 resources.
2. With movie-ranking-v2 props, the HttpApi, routes, integration, function and distribution logical IDs and properties match its current `edge-routing.ts` template.
3. With identity-service `ids` overrides, logical IDs `Distribution`, `LambdaIntegration` and `PortalOAC` are produced (throttles and cached behaviors come in TASK-0006).

## Acceptance Criteria

```gherkin
Scenario: Default edge routing synthesizes OAC SPA rewrite and uncached API behaviors without a domain
  Given createEdgeRouting called with a site bucket, a live alias, and uncachedPathPatterns ["/api/*", "/healthz"] and no domainName
  When Ops asserts the template with Template.fromStack
  Then it contains SiteDistribution, SpaRewriteFunction, HttpApi, and ApiLambdaIntegration with CACHING_DISABLED behaviors for each uncached pattern
  And it contains zero AWS::CertificateManager::Certificate and zero AWS::Route53::RecordSet resources
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For any subset of `ids` overrides, each overridden logical ID appears exactly once and the non-overridden ones keep their defaults. Every `uncachedPathPatterns` entry yields exactly one additional cache behavior.

## Mutation Testing Scope
- `src/edge-routing/**` (excluding the `SPA_REWRITE_CODE` string literal)

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
