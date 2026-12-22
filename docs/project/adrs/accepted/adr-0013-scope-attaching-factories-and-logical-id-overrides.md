# ADR-0013: Scope-Attaching Factories and Logical-ID Overrides

## Status
Accepted

## Date
2026-12-21

## Context
`identity-service` (`IdentityServiceStack`) and `movie-ranking-v2` (`MovieRankingV2Stack`) are both live in AWS. Auditing `infra/lib/*.ts` across both repos revealed minor logical-ID differences:
- S3 Bucket: `"PortalBucket"` vs `"SiteBucket"`
- CloudFront Distribution: `"Distribution"` vs `"SiteDistribution"`
- CloudFront OAC: explicit `"PortalOAC"` vs implicit inside `S3BucketOrigin.withOriginAccessControl()`
- API Gateway Integration: `"LambdaIntegration"` vs `"ApiLambdaIntegration"`
- Outputs: `PortalBucketName` / `CustomDomainUrl` / `HttpApiUrl` vs `SiteBucketName` / `DomainUrl` / `HttpApiEndpoint`

Wrapping resources inside a nested `class EdgeRouting extends Construct` would prefix every CloudFormation logical ID with the construct's ID and force destructive resource replacements on live stacks.

## Decision
1. Implement `createEdgeRouting`, `createGitHubDeployRole`, and `createGitHubPreflightRole` as **scope-attaching factory functions** taking `scope: cdk.Stack` (or parent `Construct`) directly, preserving flat CloudFormation logical IDs.
2. Provide sensible default IDs (`SiteBucket`, `SiteDistribution`, `ApiLambdaIntegration`, etc.) for Project #3+, alongside an optional `ids` override bag (`distributionId`, `integrationId`, `explicitOacId`, `httpApiId`, `spaRewriteFunctionId`) so live stacks migrate with **zero** CloudFormation replacements.

## Consequences
- **Positive**: `IdentityServiceStack` and `MovieRankingV2Stack` can adopt `platform-cdk` with zero CloudFormation downtime or resource replacement.
- **Negative**: Factory function signatures include an optional `ids` configuration object that must remain backward-compatible.
