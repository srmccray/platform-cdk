# Delivery Roadmap

## Milestone 1: Foundation, OIDC, Domain & Edge Routing (`PRD-0001`, `PRD-0002`)
- `TASK-0001` (spike): `node:test` harness, property/mutation tooling ADR, shared `src/core/` (`resolveStage`, `cleanSsmPrefix`), `cdk-nag` test helpers, pytest-bdd bridge.
- `TASK-0002`, `TASK-0003`: `createGitHubDeployRole` / `createGitHubPreflightRole` inline factories and standalone `GitHubOidcRoleStack` (`DeployRoleArn`, `PreflightRoleArn`).
- `TASK-0004`, `TASK-0005`, `TASK-0006`: `resolveCustomDomain` / `attachAliasRecords`, scope-attaching `createEdgeRouting` with `ids` overrides, route-mode and origin-domain strategies, per-route throttles, and custom cached behaviors.

## Milestone 2: Serverless Stack Primitives & Monitoring (`PRD-0003`, `PRD-0004`)
- `TASK-0007`, `TASK-0008`, `TASK-0009`: secure S3/ECR factories, ARM64 `createContainerFunction` (`asset` | `ecr` code source, `logRetention` | explicit `ApiLogGroup`) + `LiveAlias`, and the ADR-0015 `emitStandardOutputs` contract with legacy aliases.
- `TASK-0010`: parameterized `ApiMonitoring` (1 SNS topic + 4 alarms).

## Milestone 3: Parity Harness, Dogfooded CI, Docs & Live Migrations (`PRD-0005`)
- `TASK-0011`: `cdk-nag` suite, consumer-equivalent logical-ID parity fixtures, `check:dist` negative gate.
- `TASK-0012`: dogfood SHA-pinned `platform-ci` actions, supply-chain, dependency-audit, and `specops-guard` in `ci.yml`.
- `TASK-0013`: Diataxis consumer guide, construct reference, zero-replacement migration runbook, `v0.1.0` release SHA.
- `TASK-0014` → `TASK-0015`: cut over `movie-ranking-v2` (canary, plus additive `ApiMonitoring`), then `identity-service`, each in standalone infra-only PRs with zero `cdk diff` replacements.

## Milestone 4: Agent-First Polyrepo Consumer Documentation (`PRD-0006`)
- `TASK-0018`: polyrepo README, new-service bootstrap, upgrade, and change-a-construct runbooks, naming-and-outputs reference, architecture explanation, and `npm test` drift gates for exports, links, and compiled examples.
