# Delivery Roadmap

## Milestone 1: OIDC, Domain & Edge Routing (`PRD-0001`, `PRD-0002`)
- Extract `GitHubOidcRoleStack`, `createGitHubDeployRole`, `createGitHubPreflightRole`, `resolveCustomDomain`, `attachAliasRecords`, and `createEdgeRouting` with `ids` overrides.

## Milestone 2: Serverless Stack Primitives & Monitoring (`PRD-0003`, `PRD-0004`)
- Extract S3/ECR/ARM64 `DockerImageFunction` + `live` alias + standard `CfnOutput` primitives and parameterized `ApiMonitoring`.

## Milestone 3: Parity Harness, `cdk-nag` & Live Migrations (`PRD-0005`)
- Add `cdk-nag` assertions and CloudFormation logical-ID parity tests, then migrate `movie-ranking-v2` and `identity-service` in standalone infra-only PRs verified by `cdk diff`.
