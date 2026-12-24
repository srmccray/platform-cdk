---
id: '0001'
title: GitHub OIDC Bootstrap and Least-Privilege Roles
status: Accepted
created: 2026-12-21
target_persona: Ops
component: oidc
---

# PRD-0001 — GitHub OIDC Bootstrap and Least-Privilege Roles

## Who this is for

- **Ops**: Needs a reusable, least-privilege GitHub Actions OIDC bootstrap stack and role factories aligned with `platform-ci`'s `REQUIRED_DEPLOY_ACTIONS` across every polyrepo service.

## What the person cannot do today

- `movie-ranking-v2/infra/lib/deploy-role.ts` hardcodes `movie-ranking-v2-*` names inside `MovieRankingOidcRoleStack`, while `identity-service/infra/lib/deploy-role.ts` creates roles inline inside `IdentityServiceStack`.

## What good looks like

1. Export a parameterized `GitHubOidcRoleStack` (parameterized by `serviceName`, `githubRepo`, `stackNamePrefix`, `cleanSsmPrefix`, `bucketNamePattern`, `ecrRepoPattern`, `lambdaFunctionPattern`, optional `stage`) emitting `DeployRoleArn` and `PreflightRoleArn` outputs.
2. Export `createGitHubDeployRole(scope, props)` and `createGitHubPreflightRole(scope, props)` scope-attaching helpers preserving `"GitHubActionsDeployRole"` and `"GitHubActionsPreflightRole"` logical IDs for inline stacks.
3. Grant the exact resource-scoped IAM actions required by `platform-ci` (`s3:ListBucket`/`GetObject`/`PutObject`/`DeleteObject`, `ecr:*` push/pull/policy, `cloudfront:CreateInvalidation`, `lambda` code/version/alias lifecycle, `ssm:GetParameter*`, `cloudformation:DescribeStacks`, `sts:AssumeRole` on `cdk-*`), plus read-only `iam:SimulatePrincipalPolicy` on the preflight role.

## What this does not do

- Create long-lived IAM access keys or grant `iam:*` / `AdministratorAccess` to GitHub Actions roles.

## Checkable Outcomes

1. `Template.fromStack` assertions on `GitHubOidcRoleStack` verify exact OIDC trust conditions (`aud = sts.amazonaws.com` and `sub` matching `repo:<owner>/<repo>:*`) and every required deploy/preflight IAM action.
2. `createGitHubDeployRole` and `createGitHubPreflightRole` synthesize `"GitHubActionsDeployRole"` and `"GitHubActionsPreflightRole"` logical IDs matching `IdentityServiceStack`.
3. `cdk-nag` `AwsSolutionsChecks` passes on `GitHubOidcRoleStack` with zero unacknowledged errors.

## Linked User Stories

- [`US-0001`: Bootstrap GitHub OIDC deploy and preflight roles from a shared stack or inline factories](../../user_stories/accepted/us-0001-bootstrap-github-oidc-deploy-and-preflight-roles-f.md)

## Implementing Backlog Tasks

- [`TASK-0002`: GitHub OIDC deploy and preflight role factories with IdentityServiceStack parity](../../backlog/complete/0002-github-oidc-deploy-and-preflight-role-factories-wi.md)
- [`TASK-0003`: Standalone GitHubOidcRoleStack bootstrap with DeployRoleArn and PreflightRoleArn outputs](../../backlog/complete/0003-standalone-githuboidcrolestack-bootstrap-with-depl.md)
