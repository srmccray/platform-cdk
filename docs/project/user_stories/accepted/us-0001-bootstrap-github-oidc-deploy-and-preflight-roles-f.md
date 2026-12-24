---
id: '0001'
title: "Bootstrap GitHub OIDC deploy and preflight roles from a shared stack or inline factories"
status: Accepted
created: 2026-12-23
persona: "Ops"
target_bc: "oidc"
feature: "FEAT-OIDC-01"
governing_prd: "PRD-0001"
scenarios:
  - "Standalone GitHubOidcRoleStack emits least-privilege deploy and preflight roles"
  - "Inline role factories preserve IdentityServiceStack logical IDs"
---

# US-0001 — Bootstrap GitHub OIDC deploy and preflight roles from a shared stack or inline factories

## Governing PRD
- [`PRD-0001: GitHub OIDC Bootstrap and Least-Privilege Roles`](../../product/accepted/prd-0001-github-oidc-bootstrap-and-least-privilege-roles.md)

## User Story

**As** Ops,
**I want** a parameterized `GitHubOidcRoleStack` plus `createGitHubDeployRole` / `createGitHubPreflightRole` scope-attaching factories,
**So that** every polyrepo service bootstraps least-privilege GitHub Actions OIDC roles matching `platform-ci`'s `REQUIRED_DEPLOY_ACTIONS` without copying `deploy-role.ts`.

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

```gherkin
Scenario: Inline role factories preserve IdentityServiceStack logical IDs
  Given a stack that calls createGitHubDeployRole and createGitHubPreflightRole directly on the stack scope
  When Ops synthesizes the template
  Then the roles have logical IDs "GitHubActionsDeployRole" and "GitHubActionsPreflightRole" with no nested construct path prefix
```
