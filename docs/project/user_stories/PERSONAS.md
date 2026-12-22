# User Personas

Archetypes representing the engineers and operators consuming `@srmccray/platform-cdk` across the `srmccray` polyrepo.

---

## 1. Dev — The Polyrepo Service Architect
- **Role**: Builds new serverless applications (Project #3) and maintains `identity-service` and `movie-ranking-v2` infrastructure.
- **Context**: Imports `@srmccray/platform-cdk` via `git+https://github.com/srmccray/platform-cdk.git#<40-char-sha>` with `npm ci --ignore-scripts`.
- **Pain Points**:
  - Copying 250+ lines of boilerplate CDK constructs (`deploy-role.ts`, `domain.ts`, `edge-routing.ts`, `monitoring.ts`) into every new repository.
  - Bootstrapping GitHub OIDC IAM roles before the primary application stack can deploy.
- **Goals**:
  - Compose a low-cost (`<$2/month` idle) ARM64 Lambda + CloudFront/S3 + HTTP API v2 stack in under 60 lines of TypeScript.
  - Install `platform-cdk` cleanly under `.npmrc` `ignore-scripts=true` via committed `dist/` artifacts.
- **Success signals**: `cdk synth` succeeds offline; `npm ci --ignore-scripts` resolves `@srmccray/platform-cdk` with zero lifecycle scripts.

---

## 2. Ops — The CloudFormation & Production Reliability Operator
- **Role**: Owns live AWS stacks (`IdentityServiceStack`, `MovieRankingV2Stack`), CloudWatch alarms, and zero-downtime deployments.
- **Pain Points**:
  - Refactoring shared CDK constructs can silently alter CloudFormation logical IDs and trigger destructive resource replacements (S3 bucket, CloudFront distribution, API Gateway).
  - Production alerts (`ApiMonitoring`) exist in `identity-service` but drifted out of `movie-ranking-v2`.
- **Goals**:
  - Migrate live stacks onto `platform-cdk` with zero CloudFormation resource replacements verified by `cdk diff`.
  - Standardize `CfnOutput` keys (`SiteBucketName`, `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri`, `DomainUrl`) for `platform-ci`'s `reusable-deploy-serverless.yml`.
- **Success signals**: `cdk diff` shows zero `requires replacement` or `[-]` deletions during migration; all services emit standardized alarms and outputs.

---

## 3. Robin — The Infrastructure Security & Supply-Chain Reviewer
- **Role**: Audits IAM least-privilege boundaries, `cdk-nag` compliance, and ADR-0020 supply-chain pinning.
- **Pain Points**:
  - Over-broad wildcard IAM policies or missing `enforceSSL: true` / `BLOCK_ALL` bucket settings across services.
  - `dist/` build artifacts drifting out of sync with `src/*.ts`.
- **Goals**:
  - Verify every construct against `aws-cdk-lib/assertions` `Template.fromStack(...)` and `cdk-nag` `AwsSolutionsChecks`.
  - Enforce deterministic `dist/` parity (`npm run check:dist`) and exact dependency pins in CI.
- **Success signals**: Zero unacknowledged `cdk-nag` errors; `npm run check:dist` exits `0` on every PR.
