---
id: 0019
title: Add createScheduledInvocation for EventBridge Scheduler targets on a Lambda
  live alias
status: Complete
dependencies:
- TASK-0008
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0003
governing_stories:
- US-0003
target_bc: serverless_api
---

# TASK-0019: Add createScheduledInvocation for EventBridge Scheduler targets on a Lambda live alias

## Summary
Add `createScheduledInvocation(scope, props)` to `src/serverless-api/schedule.ts`. It creates an `AWS::Scheduler::Schedule` that invokes a Lambda target (normally the `live` alias from `createContainerFunction`), with these defaults:
- **Payload:** a JSON payload.
- **Timing:** timezone `UTC`; the flexible window is off unless set.
- **Retries:** a policy with `retryAttempts` 2 and `maximumEventAge` 1 hour.
- **Dead-letter queue:** an SQS queue with SSE and an `aws:SecureTransport` deny.
- **Role:** a least-privilege scheduler role scoped to the target ARN and the DLQ, and assumable only from this account.

Pure helpers `validateScheduleExpression` and `scheduleNameFor` are exported for consumers and property tests.

## Problem Statement & Context
platform-cdk exports OIDC, edge routing, serverless API and monitoring factories, but nothing that runs a function on a timer.

local-weather is the first consumer that needs one. It runs an hourly collector and a 15-minute alert poller (its TASK-0005, TASK-0011, TASK-0033). Copying construct code into a service's `infra/` is forbidden (upstream-first), so the construct lands here.

Targeting the alias rather than `$LATEST` means platform-ci's alias promotion and rollback move the schedule's target automatically.

The resources are new and opt-in. Existing consumers synthesize byte-identical templates.

## Acceptance Criteria

```gherkin
Scenario: Schedule targets the live alias, not $LATEST
  Given a stack composing createContainerFunction and createScheduledInvocation with rate(1 hour)
  When Dev synthesizes the template
  Then one AWS::Scheduler::Schedule targets the live alias ARN with the given payload and a retry policy
  And the scheduler role may invoke only that alias and send only to its dead-letter queue
```

```gherkin
Scenario: Invalid schedule expressions fail at synth time
  Given createScheduledInvocation called with a malformed rate, cron or at expression
  When Dev synthesizes the template
  Then construction throws an error naming the expression
```

## Property Invariants
- For any valid `rate(n unit)` (n >= 1, singular unit iff n = 1), any 6-field `cron(...)` or any `at(yyyy-mm-ddThh:mm:ss)` expression, exactly one `AWS::Scheduler::Schedule` is synthesized with that expression.
- Malformed expressions (wrong unit plurality, n = 0, 5- or 7-field cron, junk) are always rejected.
- `scheduleNameFor` always yields at most 64 characters from `[0-9A-Za-z-_.]`, ends with the stage suffix, and is deterministic.

## Mutation Testing Scope
- `src/serverless-api/schedule.ts`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and `fast-check` properties pass via the public `src/index.ts` frontdoor (`npm test`). The Gherkin scenarios pass via `uv run pytest`.
2. The cdk-nag suite covers a stack with a schedule and has zero unsuppressed errors. Consumer parity fixtures stay unchanged.
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv lock --check` and `uv run platform-ci invariants --all` pass.
4. `docs/reference/constructs.md` documents every new export. Every new source and test file is under 400 lines (ADR-0002).
5. A release row (minor bump; additive, opt-in, no consumer impact) is recorded after integration.

## Completion Evidence
- **Merged:** spec #2 and feature #3 (`09bece0`, `feat(task-0019)`), rebased onto `main`.
- **Released:** v0.2.0 at `7f2192fc450d33fcb33156b9bb7074d35a28441f` (tag `v0.2.0`), with `PLATFORM_CDK_VERSION` and `dist/` rebuilt (`npm run check:dist` clean). The row in `docs/reference/releases.md` records the consumer impact as additive (no-op for consumers that do not call it).
- **Tests:** `npm test` 87/87, including the 9 `tests/schedule.test.ts` cases and both US-0003 scenario names. The cdk-nag suite stack now carries a nightly schedule, and `AwsSolutions-SQS3` is the only suppression. `uv run pytest` 24 passed; `tests_bdd/test_release_consumption.py` installs and synthesizes from the v0.2.0 SHA.
- **Gates:** `spec-ops health`, `platform-ci invariants --all`, `supply-chain` and `specops-guard --check-graph` pass.
- **First consumer:** local-weather (its Group E ingestion schedule) will pin the v0.2.0 SHA.
