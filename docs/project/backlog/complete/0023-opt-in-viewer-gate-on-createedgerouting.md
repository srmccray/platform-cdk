---
id: '0023'
title: "Opt-in viewer gate on createEdgeRouting"
status: Complete
prs: ["#17"]
created: 2026-12-25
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

# TASK-0023: Opt-in viewer gate on createEdgeRouting

## Summary
Add an optional `viewerGate` prop to `createEdgeRouting`, so a consumer can require sign-in before CloudFront serves any page. local-weather needs this for its PRD-0010 (a private site).

When `viewerGate` is set:
- **One composed function on the default behaviour.** CloudFront allows one function per event type per behaviour, so the gate and the SPA rewrite share a single `cloudfront-js-2.0` viewer-request function under the existing `SpaRewriteFunction` logical id.
- **The cookie check.** The function reads cookie `cookieName` (default `site_session`). It holds a compact HS256 JWT: header `{"alg":"HS256","kid":...}` and payload `{"exp":<unix seconds>,...}`. The signature must be HMAC-SHA256 over `header.payload`, with the key stored under `kid` in a new CloudFront `KeyValueStore`. It is compared in constant time, and `exp` must be in the future.
- **Pass.** A valid cookie gets the existing SPA rewrite: extensionless URIs become `/index.html`.
- **Fail, page request.** `302` to `signInPath?return_to=<encoded uri and query>`, with `cache-control: no-store`.
- **Fail, JSON path.** A URI matching `jsonPathPatterns` answers `401` with `cache-control: no-store` instead. A pattern ending in `*` is a prefix, otherwise it is exact (for example `/data/*`).
- **Cached API behaviours** (`cachedBehaviors`) get a gate-only function without the rewrite.
- **Uncached API behaviours** (`uncachedPathPatterns`, by default `/api/*` and `/healthz`) are never gated, so sign-in and health checks keep working.
- **The result** exposes `viewerGate: { keyValueStore, function }`. The consumer seeds and rotates keys with `aws cloudfront-keyvaluestore put-key`.

The change is additive: without `viewerGate`, the synthesized templates are unchanged and every parity fixture still matches.

## Problem Statement & Context
Why this design (researched 2026-12-25 in local-weather's PRD-0010):
- **Only HMAC at the edge.** CloudFront Functions runtime 2.0 has HMAC and KeyValueStore but no RSA, so an RS256 access token cannot be verified there. The consumer instead mints its own short-lived HS256 site cookie.
- **The rewrite is fixed today.** It is runtime-1.0 inline code with no consumer hook, so the change has to land here (ADR-0017 upstream-first in consumers).
- **Lambda@Edge was rejected.** It is region-pinned, has cold starts and costs more per request.
- **CloudFront signed cookies were rejected.** They give a bare `403` and need an RSA key group.

## Acceptance Criteria
```gherkin
Scenario: Viewer gate redirects unsigned page requests and rejects unsigned JSON with 401
  Given createEdgeRouting with viewerGate signInPath "/api/v1/auth/resume" and jsonPathPatterns ["/data/*"]
  When the synthesized viewer-request function runs against a request for "/history" with no session cookie
  Then it answers 302 with Location "/api/v1/auth/resume?return_to=%2Fhistory" and an unsigned "/data/now.json" request answers 401

Scenario: Viewer gate forwards a valid session cookie through the SPA rewrite
  Given a KeyValueStore holding key "k1" and a cookie signed with "k1" that expires in the future
  When the synthesized viewer-request function runs against a request for "/history"
  Then the request is forwarded with uri "/index.html", and expired, tampered, wrong-alg or unknown-kid cookies are redirected instead

Scenario: Viewer gate leaves API and health behaviors ungated and changes nothing when unset
  Given a gated distribution with a cached behavior
  When Ops asserts the template with Template.fromStack
  Then the default and cached behaviors carry a cloudfront-js-2.0 function bound to the KeyValueStore, "/api/*" and "/healthz" carry none, and without viewerGate the template is unchanged
```

## Property Invariants (fast-check)
- A token with any single mutated character in its header, payload or signature is never forwarded.
- For any URI without a dot, a forwarded request is rewritten to `/index.html`, exactly as the ungated rewrite does.

## Mutation Testing Scope
- `src/edge-routing/viewer-gate.ts`: covered by exhaustive assertions and properties, per ADR-0016 (no Stryker).

## Definition of Done
1. The function code is tested in `node:test` by executing the exact synthesized code string, with Node `crypto` and an in-memory KeyValueStore. The code is checked to be under the 10 KB CloudFront Functions limit.
2. Existing parity fixtures are unchanged, and a cdk-nag suite run stays clean.
3. `dist/` is rebuilt (`npm run check:dist`).
4. `docs/` documents `viewerGate`, the cookie format, and seeding the first key.
5. `npm test`, `uv run pytest` and `uv run spec-ops health` pass.

## Completion Evidence (2026-12-25)

Released in **v0.3.0** (`b3900b491948b3d6d7b0faae8d7cea85842a218b`).

- Without `viewerGate`, templates are unchanged and both parity fixtures still match.
- Tests run the exact synthesized function code with Node `crypto` and an in-memory KeyValueStore.
- fast-check covers token tampering and the SPA rewrite.
- #17 also fixed `test_dist_gate.py`, which leaked fixture commits into the branch being pushed when it ran under `pre-push`.
