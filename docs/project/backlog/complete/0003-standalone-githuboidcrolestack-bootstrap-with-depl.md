---
id: '0003'
title: Standalone GitHubOidcRoleStack bootstrap with DeployRoleArn and PreflightRoleArn
  outputs
status: Complete
dependencies:
- TASK-0002
governing_adrs:
- ADR-0009
- ADR-0015
governing_prds:
- PRD-0001
governing_stories:
- US-0001
target_bc: oidc
---

# TASK-0003: Standalone GitHubOidcRoleStack bootstrap with DeployRoleArn and PreflightRoleArn outputs

## Summary
Generalize `movie-ranking-v2/infra/lib/deploy-role.ts` `MovieRankingOidcRoleStack` into `GitHubOidcRoleStack` in `src/oidc/stack.ts` (ADR-0015). It reuses the TASK-0002 factories and `buildDeployPolicyStatements`.
- Props: `serviceName`, `githubRepo`, `stackNamePrefix`, `cleanSsmPrefix`, optional `stage`, `bucketNamePattern` (default `<stackNamePrefix lowercased>-*`), `ecrRepoPattern`, `lambdaFunctionPattern`, `distributionId` (default `*`), `cdkQualifier`.
- Emits `DeployRoleArn` and `PreflightRoleArn` `CfnOutput`s.
- The role names must reproduce `movie-ranking-v2-deploy` and `movie-ranking-v2-preflight`, and every logical ID must match the live `MovieRankingOidcRoleStack`. This is required for the TASK-0014 cutover.

## Checkable Outcomes
1. `GitHubOidcRoleStack` synthesizes exactly 2 `AWS::IAM::Role` resources plus inline policies, and 2 outputs.
2. With movie-ranking-v2 props, the logical IDs, role names and policy documents equal those of the current `MovieRankingOidcRoleStack` (fixture snapshot of its synthesized IAM resources).
3. `AwsSolutionsChecks` reports 0 unsuppressed errors on the stack (`AwsSolutions-IAM5` wildcard suppressions carry written reasons).

## Acceptance Criteria

```gherkin
Scenario: Standalone GitHubOidcRoleStack emits least-privilege deploy and preflight roles
  Given a GitHubOidcRoleStack synthesized with serviceName "movie-ranking-v2", githubRepo "srmccray/movie-ranking-v2", and stackNamePrefix "MovieRankingV2Stack"
  When Ops asserts the template with Template.fromStack
  Then both roles trust only token.actions.githubusercontent.com with aud "sts.amazonaws.com" and sub "repo:srmccray/movie-ranking-v2:*"
  And the deploy role grants exactly the resource-scoped S3, ECR, CloudFront, Lambda, SSM, CloudFormation, and cdk-* AssumeRole actions
  And the preflight role grants read-only iam:SimulatePrincipalPolicy
  And the stack emits DeployRoleArn and PreflightRoleArn outputs with zero iam:* or AdministratorAccess grants
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For random patterns, the default `bucketNamePattern` is always the lowercased `stackNamePrefix` followed by `-*`, and both outputs always exist.

## Mutation Testing Scope
- `src/oidc/stack.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
