---
id: '0003'
title: ARM64 Container Lambda and Serverless Stack Primitives
status: Accepted
created: 2026-12-21
target_persona: Dev
component: serverless_api
---

# PRD-0003 — ARM64 Container Lambda and Serverless Stack Primitives

## Who this is for

- **Dev**: Needs standardized, low-cost (`<$2/month` idle ceiling) ARM64 Docker Lambda, S3 static bucket, ECR repository, `live` alias, and `CfnOutput` primitives for Project #3 and existing services.

## What the person cannot do today

- Every service copies `DOCKER_ASSET_EXCLUDES`, `s3.Bucket` security defaults, `ecr.Repository` lifecycle/pull-policy rules, `DockerImageFunction` + `Alias("live")` setup, and `CfnOutput` wiring into its own stack file.

## What good looks like

1. Export `DEFAULT_DOCKER_ASSET_EXCLUDES` and helper factories for:
   - Private S3 static site bucket (`BLOCK_ALL`, `S3_MANAGED`, `enforceSSL: true`, configurable `bucketLogicalId`).
   - ECR repository (`imageScanOnPush: true`, `RETAIN`, `maxImageCount: 10`, Lambda service-principal pull resource policy).
   - ARM64 `DockerImageFunction` (`Architecture.ARM_64`, active X-Ray tracing, configurable memory/timeout/log retention/reserved concurrency, SSM `GetParameter`/`GetParametersByPath` grant, optional SES grant) + `live` `lambda.Alias`.
   - Standardized `CfnOutput` emitter (`SiteBucketName`, `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri`, `DomainUrl`, `CloudFrontUrl`, `HttpApiEndpoint`) with optional legacy aliases (`PortalBucketName`, `CustomDomainUrl`, `HttpApiUrl`).

## What this does not do

- Provision RDS/Aurora instances, VPCs, or NAT Gateways.

## Checkable Outcomes

1. `Template.fromStack` asserts the synthesized `AWS::Lambda::Function` uses `arm64` architecture, `Image` package type, active tracing, and zero VPC config.
2. `Template.fromStack` asserts the `AWS::S3::Bucket` enforces `BlockPublicAcls: true` and `enforceSSL` bucket policy, and the `AWS::ECR::Repository` includes `imageScanOnPush` and a 10-image lifecycle policy.
3. Synthesizing with default options emits all 7 standard `CfnOutput` keys expected by `platform-ci`'s `reusable-deploy-serverless.yml`.

## Linked User Stories

<!-- Added when decomposed into vertical slices -->

## Implementing Backlog Tasks

<!-- Added when decomposed into vertical slices -->
