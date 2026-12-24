---
id: '0006'
title: Edge routing per-route HTTP API throttles and custom cached behaviors
status: Complete
dependencies:
- TASK-0005
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0002
governing_stories:
- US-0002
target_bc: edge_routing
---

# TASK-0006: Edge routing per-route HTTP API throttles and custom cached behaviors

## Summary
Extend `createEdgeRouting` with identity-service-only features as opt-in props:
- `routeThrottles?: Record<"METHOD /path", { rateLimit, burstLimit }>` plus `defaultRouteThrottle?` (identity: 100/200). It adds an explicit route per key, sets `CfnStage.defaultRouteSettings` and `routeSettings`, and calls `defaultStage.addDependency(cfnRoute)` for every throttled route. Without the dependency, the first deploy fails because the route key does not exist yet.
- `cachedBehaviors?: Record<pathPattern, { defaultTtl, minTtl, maxTtl, cachePolicyId? }>` creates a named `CachePolicy`, reproducing identity's `/.well-known/*` JWKS policy and its logical ID.
- `AUTH_ROUTE_THROTTLES` stays in identity-service; it is a consumer constant, not a platform default.

## Checkable Outcomes
1. Passing `routeThrottles` attaches `DefaultRouteSettings` and `RouteSettings` on `AWS::ApiGatewayV2::Stage`, with a `DependsOn` entry for each throttled route.
2. Omitting both props produces a template byte-identical to TASK-0005's output (no-regression assertion).
3. With identity-service throttles and the `/.well-known/*` behavior, the edge resources in an IdentityServiceStack-equivalent fixture match its current template.

## Acceptance Criteria

```gherkin
Scenario: Identity-service overrides and route throttles reproduce live logical IDs
  Given ids overrides distributionId "Distribution", integrationId "LambdaIntegration", explicitOacId "PortalOAC" and identity-service routeThrottles
  When Ops synthesizes the template
  Then logical IDs Distribution, LambdaIntegration, PortalOAC, HttpApi, and SpaRewriteFunction are present
  And the default AWS::ApiGatewayV2::Stage carries DefaultRouteSettings, RouteSettings, and a DependsOn entry for every throttled route
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For random throttle maps, `|RouteSettings| = |routeThrottles|`, the `DependsOn` count equals the throttled route count, and every key round-trips as `METHOD /path`.

## Mutation Testing Scope
- `src/edge-routing/throttles.ts`, `src/edge-routing/cached-behaviors.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
