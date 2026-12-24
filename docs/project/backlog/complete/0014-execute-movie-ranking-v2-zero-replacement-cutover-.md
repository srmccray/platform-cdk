---
id: '0014'
title: Execute movie-ranking-v2 zero-replacement cutover onto SHA-pinned platform-cdk
status: Complete
dependencies:
- TASK-0011
- TASK-0013
governing_adrs:
- ADR-0013
- ADR-0014
- ADR-0015
governing_prds:
- PRD-0005
- PRD-0004
governing_stories:
- US-0006
- US-0004
target_bc: serverless_api
---

# TASK-0014: Execute movie-ranking-v2 zero-replacement cutover onto SHA-pinned platform-cdk

## Summary
Cut over `srmccray/movie-ranking-v2` (canary consumer) via PRs in that repo, governed by a matching SpecOps task there:
1. **Infra-only swap PR**: pin `@srmccray/platform-cdk` by SHA in `infra/package.json`; replace `lib/deploy-role.ts`, `lib/domain.ts` and `lib/edge-routing.ts` with platform exports (`GitHubOidcRoleStack`, `createEdgeRouting` with explicit routes and the `fn-split` origin, `createContainerFunction` with the `ecr` source and `ApiLogGroup` mode). Baseline `cdk synth` before and after must diff clean. `cdk diff` against **both** `MovieRankingV2Stack` and `MovieRankingOidcRoleStack` shows 0 replacements and 0 deletions (`platform-ci aws-preflight --fail-on-replacement`).
2. **Additive monitoring PR**: add `ApiMonitoring` (closing the PRD-0004 drift). The diff must contain additions only.
3. Deploy, then confirm `https://movies.stephenmccray.com` `/healthz?check_db=true` passes `platform-ci smoke-check`. Record the real cutover notes back in TASK-0013's runbook.

## Checkable Outcomes
1. The swap PR's `cdk diff` reports 0 `requires replacement` and 0 `[-]` on both stacks.
2. The monitoring PR adds exactly 1 topic, 4 alarms and an optional subscription, and nothing else.
3. The live smoke check passes after the deploy, and duplicated `infra/lib/*.ts` files are deleted.

## Acceptance Criteria

```gherkin
Scenario: movie-ranking-v2 cutover shows zero replacements in cdk diff
  Given movie-ranking-v2/infra pins @srmccray/platform-cdk by 40-char SHA under ignore-scripts=true
  When Ops runs cdk synth before and after the swap and `platform-ci aws-preflight --fail-on-replacement` on cdk diff
  Then the diff reports zero "requires replacement" and zero resource deletions, and the live smoke check passes after deploy
```

## Property Invariants
- n/a (cross-repo execution); verified by `cdk diff` and the live smoke check.

## Mutation Testing Scope
- n/a

## Definition of Done
1. Checkable outcomes verified and evidence (PR links, `cdk diff` output, CI run) recorded in this task on integration.
2. `uv run spec-ops health` and `uv lock --check` pass in platform-cdk.

## Completion Evidence
- **movie-ranking-v2 PRs:** [#166](https://github.com/srmccray/movie-ranking-v2/pull/166) refine (ADR-0028, TASK-0111/0112), [#167](https://github.com/srmccray/movie-ranking-v2/pull/167) swap, [#168](https://github.com/srmccray/movie-ranking-v2/pull/168) monitoring, [#169](https://github.com/srmccray/movie-ranking-v2/pull/169) close. All merged and deployed through `deploy.yml`.
- **Outcome 1 (swap):**
  - Synth was identical before and after, ignoring `Metadata`, for `prod` and `staging`.
  - Live `cdk diff`: `MovieRankingV2Stack` showed *no differences*. `MovieRankingOidcRoleStack` showed 2 in-place IAM policy updates, which also appear on unmodified movie `main` (pre-existing TASK-0088 drift; that stack is deployed manually and was not deployed here).
  - 0 `requires replacement`, 0 `[-]`. `aws-preflight --fail-on-replacement` passed locally and in CI.
  - The deploy produced only `UPDATE_COMPLETE` events.
- **Outcome 2 (monitoring):** the diff added exactly 1 topic, 1 TLS-only topic policy, and 4 alarms, with nothing modified. No subscription was created, by owner choice.
- **Outcome 3:** after each deploy, `platform-ci smoke-check --base-url https://movies.stephenmccray.com --check-db` passed. `infra/lib/{deploy-role,domain,edge-routing}.ts` were deleted. The cutover notes are recorded in `docs/how-to/migrate-existing-service.md`.
