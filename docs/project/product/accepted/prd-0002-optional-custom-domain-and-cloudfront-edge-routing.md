---
id: '0002'
title: Optional Custom Domain and CloudFront Edge Routing
status: Accepted
created: 2026-12-21
target_persona: Ops
component: edge_routing
---

# PRD-0002 — Optional Custom Domain and CloudFront Edge Routing

## Who this is for

- **Ops**: Needs reusable custom domain (ACM + Route53) and CloudFront/S3 OAC + HTTP API v2 edge routing constructs that preserve live stack logical IDs.

## What the person cannot do today

- `movie-ranking-v2` added optional `domainName?` bootstrapping to `domain.ts`, while `identity-service/infra/lib/edge-routing.ts` has per-route API Gateway throttling (`CfnStage.routeSettings` + route dependency guards) and custom cached behaviors (`/.well-known/*`) that `movie-ranking-v2` lacks.

## What good looks like

1. Export `resolveCustomDomain` and `attachAliasRecords` in `src/domain/` supporting optional `domainName`, imported `certificateArn` or DNS-validated `Certificate`, and Route53 `A`/`AAAA` CloudFront alias records.
2. Export `createEdgeRouting(scope: cdk.Stack, props)` and `SPA_REWRITE_CODE` in `src/edge-routing/` supporting:
   - Configurable uncached API path prefixes (e.g., `["/api/*", "/healthz"]` or `["/v1/*", "/oauth/*", "/healthz", "/openapi.json"]`).
   - Optional custom cached behaviors (e.g., `/.well-known/*` with configurable TTLs).
   - Optional per-route HTTP API throttling (`defaultRouteThrottle` and `routeThrottles` map with `CfnStage` dependency wiring).
   - Optional `ids` overrides (`httpApiId`, `integrationId`, `distributionId`, `explicitOacId`, `spaRewriteFunctionId`).

## What this does not do

- Provision NAT Gateways, VPCs, or CloudFront WAF ACLs by default (preserving `<$2/month` idle target).

## Checkable Outcomes

1. `Template.fromStack` verifies `createEdgeRouting` synthesizes S3 OAC, `SpaRewriteFunction`, HTTP API v2 default/uncached behaviors, and optional `A`/`AAAA` alias records when `domainName` + `hostedZoneId` are provided, and omits Route53/ACM resources when `domainName` is omitted.
2. Passing `identity-service` `ids` overrides (`distributionId: "Distribution"`, `integrationId: "LambdaIntegration"`, `explicitOacId: "PortalOAC"`) produces identical CloudFormation logical IDs to `IdentityServiceStack`.
3. Passing `routeThrottles` attaches `DefaultRouteSettings` and `RouteSettings` on `AWS::ApiGatewayV2::Stage` with explicit `DependsOn` entries for each throttled route.

## Linked User Stories

- [`US-0002`: Compose optional custom domain and CloudFront HTTP API edge routing with preserved logical IDs](../../user_stories/accepted/us-0002-compose-optional-custom-domain-and-cloudfront-http.md)

## Implementing Backlog Tasks

- [`TASK-0004`: Optional custom domain ACM certificate and Route53 alias record helpers](../../backlog/complete/0004-optional-custom-domain-acm-certificate-and-route53.md)
- [`TASK-0005`: Scope-attaching createEdgeRouting with OAC SPA rewrite uncached API paths and ids overrides](../../backlog/complete/0005-scope-attaching-createedgerouting-with-oac-spa-rew.md)
- [`TASK-0006`: Edge routing per-route HTTP API throttles and custom cached behaviors](../../backlog/complete/0006-edge-routing-per-route-http-api-throttles-and-cust.md)
- [`TASK-0023`: Opt-in viewer gate on createEdgeRouting](../../backlog/complete/0023-opt-in-viewer-gate-on-createedgerouting.md)
