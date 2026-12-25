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

- [`US-0005`: Gate dist freshness cdk-nag compliance and logical-ID parity before any live migration](../../user_stories/accepted/us-0005-gate-dist-freshness-cdk-nag-compliance-and-logical.md)
- [`US-0006`: Migrate movie-ranking-v2 and then identity-service onto SHA-pinned platform-cdk with zero replacements](../../user_stories/accepted/us-0006-migrate-movie-ranking-v2-and-then-identity-service.md)

## Implementing Backlog Tasks

- [`TASK-0001`: Initial Architecture Spike and System Foundation](../../backlog/complete/0001-initial-architecture-spike-and-setup.md)
- [`TASK-0011`: cdk-nag compliance suite consumer-equivalent logical-ID parity fixtures and dist drift gate](../../backlog/complete/0011-cdk-nag-compliance-suite-consumer-equivalent-logic.md)
- [`TASK-0012`: Dogfood SHA-pinned platform-ci actions and supply-chain gates in platform-cdk CI](../../backlog/complete/0012-dogfood-sha-pinned-platform-ci-actions-and-supply-.md)
- [`TASK-0013`: Diataxis consumer guide construct API reference migration runbook and first release SHA](../../backlog/complete/0013-diataxis-consumer-guide-construct-api-reference-mi.md)
- [`TASK-0014`: Execute movie-ranking-v2 zero-replacement cutover onto SHA-pinned platform-cdk](../../backlog/complete/0014-execute-movie-ranking-v2-zero-replacement-cutover-.md)
- [`TASK-0015`: Execute identity-service zero-replacement cutover onto SHA-pinned platform-cdk](../../backlog/complete/0015-execute-identity-service-zero-replacement-cutover-.md)
- [`TASK-0016`: Upstream spec-ops secret scanner false positive on npm lockfile SRI integrity hashes](../../backlog/complete/0016-upstream-spec-ops-secret-scanner-false-positive-on.md)
- [`TASK-0017`: Upstream platform-ci hooks compatibility with spec-ops worktree finish and TypeScript repos](../../backlog/complete/0017-upstream-platform-ci-hooks-compatibility-with-spec.md)
- [`TASK-0020`: Adopt tagged first-party releases and auto-merged pin bumps](../../backlog/complete/0020-adopt-tagged-first-party-releases-and-auto-merged-p.md)
- [`TASK-0021`: Document release-driving commit messages and automated pin bumps for agents](../../backlog/complete/0021-document-release-driving-commit-messages-and-automa.md)
- [`TASK-0022`: Keep auto-merge pin PRs up to date with main](../../backlog/complete/0022-keep-auto-merge-pin-prs-up-to-date-with-main.md)
