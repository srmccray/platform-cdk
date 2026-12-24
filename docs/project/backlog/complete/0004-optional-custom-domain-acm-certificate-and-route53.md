---
id: '0004'
title: Optional custom domain ACM certificate and Route53 alias record helpers
status: Complete
dependencies:
- TASK-0001
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0002
governing_stories:
- US-0002
target_bc: domain
---

# TASK-0004: Optional custom domain ACM certificate and Route53 alias record helpers

## Summary
Unify `identity-service/infra/lib/domain.ts` (required domain) and `movie-ranking-v2/infra/lib/domain.ts` (optional `domainName?`) into `src/domain/`.
- `resolveCustomDomain(scope, { domainName?, hostedZoneName?, hostedZoneId?, certificateArn? }) -> { domainNames?, certificate?, hostedZone? }`. It returns empty when `domainName` is omitted. It imports the certificate by ARN, or creates a DNS-validated `Certificate` (the us-east-1 requirement is documented). It uses `HostedZone.fromHostedZoneAttributes` when `hostedZoneId` is given and `fromLookup` otherwise.
- `attachAliasRecords(scope, distribution, domainName?, hostedZone?)` creates Route53 `A` and `AAAA` alias records only when both are present.
- Preserve both consumers' current construct IDs for the certificate, zone and records. Diff both `domain.ts` files and resolve every divergence with an option, not a behaviour change.

## Checkable Outcomes
1. When `domainName` is omitted, the template has 0 `AWS::CertificateManager::Certificate` and 0 `AWS::Route53::RecordSet` resources.
2. With `domainName` + `hostedZoneId` + `certificateArn`, the template has 0 certificates, 1 `A` and 1 `AAAA` alias record, and the distribution aliases the domain.
3. With identity-service and movie-ranking-v2 inputs, the record and certificate logical IDs equal each consumer's current IDs.

## Acceptance Criteria

```gherkin
Scenario: Custom domain attaches ACM certificate and Route53 alias records
  Given createEdgeRouting called with domainName "movies.stephenmccray.com", hostedZoneName "stephenmccray.com", and hostedZoneId
  When Ops synthesizes the template
  Then the distribution aliases the domain with a DNS-validated or imported certificate
  And A and AAAA alias records target the distribution
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For any combination of optional inputs, no Route53 or ACM resource is synthesized unless `domainName` is set.

## Mutation Testing Scope
- `src/domain/**`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
