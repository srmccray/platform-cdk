---
id: '0007'
title: Secure S3 site bucket ECR repository factories and default Docker asset excludes
status: Complete
dependencies:
- TASK-0001
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0003
governing_stories:
- US-0003
target_bc: serverless_api
---

# TASK-0007: Secure S3 site bucket ECR repository factories and default Docker asset excludes

## Summary
Extract storage primitives into `src/serverless-api/`:
- `DEFAULT_DOCKER_ASSET_EXCLUDES`: the identity-service list, generalized (`portal/**` becomes configurable `extraExcludes`).
- `createSiteBucket(scope, { bucketLogicalId = "SiteBucket", enforceSSL = true, removalPolicy, autoDeleteObjects })`: `BLOCK_ALL`, `S3_MANAGED`. **Parity trap**: identity's `PortalBucket` currently has **no** `enforceSSL`. The migration fixture must pass `enforceSSL: false`, or the cutover accepts an additive BucketPolicy statement. Record the decision in the task PR.
- `createApiRepository(scope, { repositoryName, lambdaSourceArnPattern })`: `imageScanOnPush`, `RETAIN`, lifecycle `maxImageCount: 10` with the existing description, and a Lambda service-principal pull resource policy whose `aws:sourceArn` pattern is configurable (identity: `function:*`; movie: `function:movie-ranking-v2-api*`). Default to `function:<repositoryName>*` (least privilege).

## Checkable Outcomes
1. The default bucket synthesizes `BlockPublicAcls/BlockPublicPolicy/IgnorePublicAcls/RestrictPublicBuckets: true`, AES256 encryption, and an `aws:SecureTransport: false` deny statement.
2. The ECR repository has `ImageScanningConfiguration.ScanOnPush: true`, `DeletionPolicy: Retain`, a 10-image lifecycle rule, and a pull policy conditioned on the configured `aws:sourceArn`.
3. With identity and movie inputs, the bucket and repository logical IDs and properties equal each consumer's current template.

## Acceptance Criteria

```gherkin
Scenario: Site bucket and ECR repository enforce secure defaults
  Given createSiteBucket and createApiRepository called with default options
  When Dev synthesizes the template
  Then the bucket blocks all public access, uses S3-managed encryption, and has an aws:SecureTransport deny policy
  And the repository scans on push, is retained, keeps at most 10 images, and allows lambda.amazonaws.com to pull
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): `DEFAULT_DOCKER_ASSET_EXCLUDES` always contains `.git/**`, `.env*`, `.venv/**`, `node_modules/**`, `infra/**` and `**/__pycache__/**`, and adding `extraExcludes` never removes defaults.

## Mutation Testing Scope
- `src/serverless-api/storage.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
