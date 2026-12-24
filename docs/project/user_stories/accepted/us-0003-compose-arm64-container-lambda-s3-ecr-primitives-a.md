---
id: '0003'
title: "Compose ARM64 container Lambda S3 ECR primitives and standard platform-ci outputs"
status: Accepted
created: 2026-12-23
persona: "Dev"
target_bc: "serverless_api"
feature: "FEAT-SAPI-03"
governing_prd: "PRD-0003"
scenarios:
  - "ARM64 container Lambda synthesizes from an image asset or an ECR tag behind a live alias"
  - "Site bucket and ECR repository enforce secure defaults"
  - "Standard CfnOutputs satisfy the platform-ci deploy contract"
---

# US-0003 — Compose ARM64 container Lambda S3 ECR primitives and standard platform-ci outputs

## Governing PRD
- [`PRD-0003: ARM64 Container Lambda and Serverless Stack Primitives`](../../product/accepted/prd-0003-arm64-container-lambda-and-serverless-stack-primitives.md)

## User Story

**As** Dev,
**I want** factories for a private S3 site bucket, an ECR repository, an ARM64 `DockerImageFunction` with a `live` alias, and a standard `CfnOutput` emitter,
**So that** Project #3 composes a `<$2/month` idle serverless stack in under 60 lines of TypeScript while existing services keep their resource shapes.

## Acceptance Criteria

```gherkin
Scenario: ARM64 container Lambda synthesizes from an image asset or an ECR tag behind a live alias
  Given createContainerFunction called once with an image-asset code source and once with an ECR repository tagOrDigest source
  When Dev asserts each template with Template.fromStack
  Then each AWS::Lambda::Function uses arm64, PackageType Image, active tracing, and no VpcConfig
  And an AWS::Lambda::Alias named "live" with logical ID LiveAlias points at the current version
  And the function role can read SSM parameters only under the configured prefix
```

```gherkin
Scenario: Site bucket and ECR repository enforce secure defaults
  Given createSiteBucket and createApiRepository called with default options
  When Dev synthesizes the template
  Then the bucket blocks all public access, uses S3-managed encryption, and has an aws:SecureTransport deny policy
  And the repository scans on push, is retained, keeps at most 10 images, and allows lambda.amazonaws.com to pull
```

```gherkin
Scenario: Standard CfnOutputs satisfy the platform-ci deploy contract
  Given emitStandardOutputs called with default options
  When Dev synthesizes the template
  Then outputs SiteBucketName, DistributionId, LambdaFunctionName, EcrRepositoryUri, DomainUrl, CloudFrontUrl, and HttpApiEndpoint exist
  And legacy aliases PortalBucketName, CustomDomainUrl, and HttpApiUrl appear only when requested
```
