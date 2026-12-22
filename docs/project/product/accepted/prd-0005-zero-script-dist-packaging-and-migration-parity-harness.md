---
id: '0005'
title: Zero-Script Dist Packaging and Migration Parity Harness
status: Accepted
created: 2026-12-21
target_persona: Robin
component: serverless_api
---

# PRD-0005 — Zero-Script Dist Packaging and Migration Parity Harness

## Who this is for

- **Robin**: Guarantees `@srmccray/platform-cdk` installs cleanly under `npm ci --ignore-scripts` and passes `cdk-nag` and CloudFormation logical-ID parity tests before any live stack migrates.

## What the person cannot do today

- No automated gate currently validates `dist/` freshness or verifies CloudFormation logical-ID parity against `IdentityServiceStack` and `MovieRankingV2Stack`.

## What good looks like

1. `npm run check:dist` builds `tsconfig.build.json` into `dist/` and fails if `git diff --exit-code dist` detects uncommitted build drift.
2. `cdk-nag` `AwsSolutionsChecks` runs in the test suite with explicit, documented suppressions for intentional serverless patterns (e.g., CloudFront default certificate when `domainName` is omitted, managed Lambda execution role).
3. Parity tests in `tests/` synthesize `IdentityServiceStack`-equivalent and `MovieRankingV2Stack`-equivalent stacks using `platform-cdk` and assert exact preservation of every critical logical ID (`PortalBucket`, `PortalOAC`, `LambdaIntegration`, `Distribution`, `SiteBucket`, `ApiLambdaIntegration`, `SiteDistribution`, `LiveAlias`, `ApiRepository`, `ApiFunction`).

## What this does not do

- Deploy live AWS stacks or assume AWS credentials during `npm test`.

## Checkable Outcomes

1. `npm run check:dist` exits `0` when `dist/` matches `src/` and exits non-zero when `src/` changes without rebuilding `dist/`.
2. `cdk-nag` assertions pass with `0` unsuppressed `AwsSolutions-*` errors across all exported constructs.
3. Logical-ID parity test suite passes `100%` of assertions for both `IdentityServiceStack` and `MovieRankingV2Stack` resource/output maps.

## Linked User Stories

<!-- Added when decomposed into vertical slices -->

## Implementing Backlog Tasks

<!-- Added when decomposed into vertical slices -->
