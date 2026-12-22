# ADR-0015: Standalone OIDC Bootstrap Stack and `platform-ci` Output Contract

## Status
Accepted

## Date
2026-12-21

## Context
In `identity-service`, the GitHub OIDC deploy/preflight roles were created inside `IdentityServiceStack`, creating a bootstrap chicken-and-egg problem on fresh AWS accounts. `movie-ranking-v2` solved this with a standalone `MovieRankingOidcRoleStack`. Meanwhile, `platform-ci`'s `reusable-deploy-serverless.yml` resolves stack outputs via `aws cloudformation describe-stacks`.

## Decision
1. Provide a standalone `GitHubOidcRoleStack` (generalized from `MovieRankingOidcRoleStack`) as the primary OIDC bootstrap mechanism, while keeping `createGitHubDeployRole` / `createGitHubPreflightRole` helpers for existing inline stacks (`IdentityServiceStack`).
2. Standardize CloudFormation `CfnOutput` keys emitted by `platform-cdk` serverless stacks (`SiteBucketName`, `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri`, `DomainUrl`, `CloudFrontUrl`, `HttpApiEndpoint`), with optional legacy aliases (`PortalBucketName`, `CustomDomainUrl`, `HttpApiUrl`).

## Consequences
- **Positive**: New services (Project #3+) bootstrap OIDC once and immediately work with `platform-ci`'s `reusable-deploy-serverless.yml` defaults.
- **Negative**: `GitHubOidcRoleStack` resource ARNs must stay synchronized with `platform-ci`'s `REQUIRED_DEPLOY_ACTIONS`.
