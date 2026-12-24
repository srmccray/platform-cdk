---
id: '0002'
title: GitHub OIDC deploy and preflight role factories with IdentityServiceStack parity
status: Complete
dependencies:
- TASK-0001
governing_adrs:
- ADR-0009
- ADR-0013
- ADR-0015
governing_prds:
- PRD-0001
governing_stories:
- US-0001
target_bc: oidc
---

# TASK-0002: GitHub OIDC deploy and preflight role factories with IdentityServiceStack parity

## Summary
Port `identity-service/infra/lib/deploy-role.ts` into `src/oidc/` as scope-attaching factories `createGitHubDeployRole(scope, props)` and `createGitHubPreflightRole(scope, props)` (ADR-0013).
- Trust policy: federated `token.actions.githubusercontent.com` provider ARN; `aud = sts.amazonaws.com`; `sub` `StringLike` on `repo:<owner>/<repo>:*` **and** the immutable-ID form `repo:<owner>@*/<repo>@*:*` (both consumers use it).
- Deploy role statements are built by a pure `buildDeployPolicyStatements(props)` shared with TASK-0003: S3 List/Get/Put/Delete on bucket ARN or pattern; ECR push/pull/policy on the repo; `cloudfront:CreateInvalidation` on the distribution; Lambda update-code/publish-version/update-alias/get on the function; `ssm:GetParameter*` under the clean prefix; `cloudformation:DescribeStacks` on `<stackName>*`; `sts:AssumeRole` on `cdk-<qualifier>-*` (default qualifier `hnb659fds`).
- Preflight role: read-only, including `iam:SimulatePrincipalPolicy` scoped to the deploy role.
- Role names follow `<serviceName>-deploy[-<stage>]` and `<serviceName>-preflight[-<stage>]` via `resolveStage`. Before finalizing defaults, diff the generated statements against both consumers' current `deploy-role.ts`.

## Checkable Outcomes
1. Called directly on a `cdk.Stack`, the factories synthesize logical IDs `GitHubActionsDeployRole` and `GitHubActionsPreflightRole`.
2. The deploy and preflight IAM action sets equal the identity-service statements (set equality asserted in tests), with no `iam:*`, `*:*` or `AdministratorAccess`.
3. Trust conditions match the PRD-0001 checkable outcome exactly for an arbitrary `owner/repo`.

## Acceptance Criteria

```gherkin
Scenario: Inline role factories preserve IdentityServiceStack logical IDs
  Given a stack that calls createGitHubDeployRole and createGitHubPreflightRole directly on the stack scope
  When Ops synthesizes the template
  Then the roles have logical IDs "GitHubActionsDeployRole" and "GitHubActionsPreflightRole" with no nested construct path prefix
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For random valid `owner/repo` strings and stages, every resource ARN in the deploy policy contains the service, prefix or pattern inputs, and no statement has `Resource: "*"` except actions that AWS cannot resource-scope (listed explicitly).

## Mutation Testing Scope
- `src/oidc/policy.ts`, `src/oidc/roles.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
