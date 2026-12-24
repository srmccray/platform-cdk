---
id: '0002'
title: "Compose optional custom domain and CloudFront HTTP API edge routing with preserved logical IDs"
status: Accepted
created: 2026-12-23
persona: "Ops"
target_bc: "edge_routing"
feature: "FEAT-EDGE-02"
governing_prd: "PRD-0002"
scenarios:
  - "Default edge routing synthesizes OAC SPA rewrite and uncached API behaviors without a domain"
  - "Custom domain attaches ACM certificate and Route53 alias records"
  - "Identity-service overrides and route throttles reproduce live logical IDs"
---

# US-0002 — Compose optional custom domain and CloudFront HTTP API edge routing with preserved logical IDs

## Governing PRD
- [`PRD-0002: Optional Custom Domain and CloudFront Edge Routing`](../../product/accepted/prd-0002-optional-custom-domain-and-cloudfront-edge-routing.md)

## User Story

**As** Ops,
**I want** `resolveCustomDomain`, `attachAliasRecords`, and a scope-attaching `createEdgeRouting` with optional `ids` overrides, route throttles, and custom cached behaviors,
**So that** `identity-service`, `movie-ranking-v2`, and Project #3 share one CloudFront/S3 OAC + HTTP API v2 edge without CloudFormation replacements.

## Acceptance Criteria

```gherkin
Scenario: Default edge routing synthesizes OAC SPA rewrite and uncached API behaviors without a domain
  Given createEdgeRouting called with a site bucket, a live alias, and uncachedPathPatterns ["/api/*", "/healthz"] and no domainName
  When Ops asserts the template with Template.fromStack
  Then it contains SiteDistribution, SpaRewriteFunction, HttpApi, and ApiLambdaIntegration with CACHING_DISABLED behaviors for each uncached pattern
  And it contains zero AWS::CertificateManager::Certificate and zero AWS::Route53::RecordSet resources
```

```gherkin
Scenario: Custom domain attaches ACM certificate and Route53 alias records
  Given createEdgeRouting called with domainName "movies.stephenmccray.com", hostedZoneName "stephenmccray.com", and hostedZoneId
  When Ops synthesizes the template
  Then the distribution aliases the domain with a DNS-validated or imported certificate
  And A and AAAA alias records target the distribution
```

```gherkin
Scenario: Identity-service overrides and route throttles reproduce live logical IDs
  Given ids overrides distributionId "Distribution", integrationId "LambdaIntegration", explicitOacId "PortalOAC" and identity-service routeThrottles
  When Ops synthesizes the template
  Then logical IDs Distribution, LambdaIntegration, PortalOAC, HttpApi, and SpaRewriteFunction are present
  And the default AWS::ApiGatewayV2::Stage carries DefaultRouteSettings, RouteSettings, and a DependsOn entry for every throttled route
```
