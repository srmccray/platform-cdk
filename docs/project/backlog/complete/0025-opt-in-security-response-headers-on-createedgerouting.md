---
id: '0025'
title: "Opt-in security response headers on createEdgeRouting"
status: Complete
prs: ["#24", "#25"]
created: 2026-12-27
target_bc: edge_routing
dependencies: []
governing_adrs:
  - ADR-0009
  - ADR-0013
  - ADR-0016
governing_prds:
  - PRD-0002
governing_stories:
  - US-0002
---

# TASK-0025: Opt-in security response headers on createEdgeRouting

## Summary
Add an optional `securityHeaders` prop to `createEdgeRouting`. When it is set, one CloudFront `ResponseHeadersPolicy` is attached to every behaviour (default, cached API and uncached API). local-weather needs it to enforce a Content Security Policy (its TASK-0052 and TASK-0053).

The policy sets:
- **`Content-Security-Policy`**: the string the consumer supplies. There is no default policy, because only the consumer knows its origins. With `reportOnly: true` the same string is sent as `Content-Security-Policy-Report-Only` instead, as a custom header, so a consumer can roll out safely.
- **`Strict-Transport-Security`**: `max-age=31536000; includeSubDomains`.
- **`X-Content-Type-Options`**: `nosniff`.
- **`Referrer-Policy`**: `strict-origin-when-cross-origin`.
- **`X-Frame-Options`**: `DENY`.
- **`Permissions-Policy`**: a consumer string, as a custom header, defaulting to `camera=(), microphone=(), geolocation=()`.

Every header overrides the origin's value.

The prop takes `{ contentSecurityPolicy, reportOnly?, permissionsPolicy?, policyId? }`. `policyId` is the logical id, defaulting to `SecurityHeadersPolicy`. The result exposes `securityHeadersPolicy`. A policy longer than CloudFront's 1783-character header limit, or an empty one, throws at synth.

The change is additive: without `securityHeaders` the synthesized templates are unchanged and every parity fixture still matches.

## Problem Statement & Context
CloudFront is the only place that sees both the S3 site and the API responses. Setting headers in the Lambda would miss the static files. The behaviour options are built inside `createEdgeRouting`, so a consumer cannot attach a policy itself without rebuilding them (ADR-0017 upstream-first in consumers).

## Acceptance Criteria
```gherkin
Scenario: Security headers attach one policy to every behaviour
  Given createEdgeRouting with securityHeaders contentSecurityPolicy "default-src 'self'" and a cached behaviour
  When Ops asserts the template with Template.fromStack
  Then one AWS::CloudFront::ResponseHeadersPolicy sets that CSP, HSTS for a year with subdomains, nosniff, strict-origin-when-cross-origin, DENY and the default Permissions-Policy, all overriding, and the default, cached, "/api/*" and "/healthz" behaviours all reference it

Scenario: Report-only sends the policy under the report-only header
  Given securityHeaders with reportOnly true
  When the template is synthesized
  Then the policy has no enforced ContentSecurityPolicy and a custom header "Content-Security-Policy-Report-Only" carries the string

Scenario: Leaving the prop out changes nothing
  Given an existing consumer's props without securityHeaders
  When the template is synthesized
  Then it has no ResponseHeadersPolicy and matches its parity fixture
```

## Property Invariants (fast-check)
- For any non-empty policy string up to 1783 characters, the synthesized policy carries it byte for byte, enforced or report-only.

## Mutation Testing Scope
- `src/edge-routing/security-headers.ts`: covered by exhaustive assertions and a property, per ADR-0016 (no Stryker).

## Definition of Done
1. Template assertions for each scenario, plus validation errors for an empty or over-long policy.
2. Existing parity fixtures are unchanged, and a cdk-nag suite run stays clean.
3. `dist/` is rebuilt (`npm run check:dist`).
4. `docs/` documents `securityHeaders`, including the report-only rollout.
5. `npm test`, `uv run pytest` and `uv run spec-ops health` pass.

## Completion Evidence (2026-12-27)

Released in **v0.4.0** (`ba55b44d6cf1b1d69de25f33c9c6cffab3991e52`).

- Without `securityHeaders`, templates are unchanged and the parity fixtures still match.
- 6 tests in `tests/edge-security-headers.test.ts`: every behaviour references the one policy, report-only, an unchanged default, validation, a byte-for-byte property, and cdk-nag clean.
- Consumed by local-weather TASK-0053 through the auto-merged pin PR (local-weather #71).
