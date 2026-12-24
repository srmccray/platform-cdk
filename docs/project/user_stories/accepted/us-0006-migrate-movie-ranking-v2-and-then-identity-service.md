---
id: '0006'
title: "Migrate movie-ranking-v2 and then identity-service onto SHA-pinned platform-cdk with zero replacements"
status: Accepted
created: 2026-12-23
persona: "Ops"
target_bc: "serverless_api"
feature: "FEAT-MIGR-06"
governing_prd: "PRD-0005"
scenarios:
  - "movie-ranking-v2 cutover shows zero replacements in cdk diff"
  - "identity-service cutover shows zero replacements in cdk diff"
---

# US-0006 — Migrate movie-ranking-v2 and then identity-service onto SHA-pinned platform-cdk with zero replacements

## Governing PRD
- [`PRD-0005: Zero-Script Dist Packaging and Migration Parity Harness`](../../product/accepted/prd-0005-zero-script-dist-packaging-and-migration-parity-harness.md)

## User Story

**As** Ops,
**I want** `movie-ranking-v2` (canary) and then `identity-service` to consume `@srmccray/platform-cdk` pinned by 40-char SHA in standalone infra-only PRs,
**So that** duplicated `infra/lib/*.ts` constructs are deleted and future fixes land once, with zero CloudFormation replacements on live stacks.

## Acceptance Criteria

```gherkin
Scenario: movie-ranking-v2 cutover shows zero replacements in cdk diff
  Given movie-ranking-v2/infra pins @srmccray/platform-cdk by 40-char SHA under ignore-scripts=true
  When Ops runs cdk synth before and after the swap and `platform-ci aws-preflight --fail-on-replacement` on cdk diff
  Then the diff reports zero "requires replacement" and zero resource deletions, and the live smoke check passes after deploy
```

```gherkin
Scenario: identity-service cutover shows zero replacements in cdk diff
  Given the movie-ranking-v2 cutover has deployed successfully
  When Ops swaps identity-service/infra/lib/*.ts for platform-cdk exports with identity-service ids overrides
  Then cdk diff reports zero replacements and zero deletions, and OIDC/JWKS smoke checks pass after deploy
```
