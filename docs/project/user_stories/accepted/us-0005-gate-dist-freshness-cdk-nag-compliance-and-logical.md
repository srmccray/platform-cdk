---
id: '0005'
title: "Gate dist freshness cdk-nag compliance and logical-ID parity before any live migration"
status: Accepted
created: 2026-12-23
persona: "Robin"
target_bc: "serverless_api"
feature: "FEAT-PARI-05"
governing_prd: "PRD-0005"
scenarios:
  - "check:dist fails on uncommitted build drift"
  - "cdk-nag AwsSolutions checks pass with documented suppressions"
  - "Consumer-equivalent stacks preserve every critical logical ID and output key"
---

# US-0005 — Gate dist freshness cdk-nag compliance and logical-ID parity before any live migration

## Governing PRD
- [`PRD-0005: Zero-Script Dist Packaging and Migration Parity Harness`](../../product/accepted/prd-0005-zero-script-dist-packaging-and-migration-parity-harness.md)

## User Story

**As** Robin,
**I want** automated `check:dist`, `cdk-nag` `AwsSolutionsChecks`, and logical-ID parity gates in `npm test` and CI,
**So that** no consumer pins a `platform-cdk` SHA whose `dist/` is stale, whose constructs fail compliance, or whose refactors would replace live resources.

## Acceptance Criteria

```gherkin
Scenario: check:dist fails on uncommitted build drift
  Given a working tree where src/ changed but dist/ was not rebuilt
  When Robin runs `npm run check:dist`
  Then the command exits non-zero, and exits 0 after `npm run build` output is committed
```

```gherkin
Scenario: cdk-nag AwsSolutions checks pass with documented suppressions
  Given every exported construct synthesized in a test stack with AwsSolutionsChecks applied
  When Robin runs `npm test`
  Then there are 0 unsuppressed AwsSolutions errors and every suppression carries a written reason
```

```gherkin
Scenario: Consumer-equivalent stacks preserve every critical logical ID and output key
  Given fixture stacks equivalent to IdentityServiceStack and MovieRankingV2Stack built only from platform-cdk exports
  When Robin runs `npm test`
  Then every logical ID and output key in docs/explanation/cdk-extraction-and-logical-id-map.md is present in the synthesized templates
```
