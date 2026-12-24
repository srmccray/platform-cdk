---
id: '0010'
title: Parameterized ApiMonitoring construct with SNS topic and four CloudWatch alarms
status: Complete
dependencies:
- TASK-0001
governing_adrs:
- ADR-0009
- ADR-0013
governing_prds:
- PRD-0004
governing_stories:
- US-0004
target_bc: monitoring
---

# TASK-0010: Parameterized ApiMonitoring construct with SNS topic and four CloudWatch alarms

## Summary
Generalize `identity-service/infra/lib/monitoring.ts` into `src/monitoring/` `ApiMonitoring` (a regular `Construct`; identity instantiates it with id `Monitoring`, so its logical IDs are path-prefixed, which must be preserved).
- Props: `serviceName`, `stage?`, `apiFunction: IFunction`, `httpApi: IHttpApi`, `alertEmail?`, `durationThresholdMs` (default `20_000`), `api5xxThreshold` (default `5`).
- Child IDs are kept verbatim: `AlertsTopic`, `LambdaErrorsAlarm`, and the existing throttles, duration-p95 and 5xx alarm IDs. Topic `<serviceName>-alarms[-stage]`; alarms `<serviceName>[-stage]-{lambda-errors,lambda-throttles,lambda-duration-p95,api-5xx}`; 5-minute period; `TreatMissingData.NOT_BREACHING`; `SnsAction` on every alarm.

## Checkable Outcomes
1. The construct synthesizes 1 `AWS::SNS::Topic` and 4 `AWS::CloudWatch::Alarm` resources, each with `TreatMissingData: notBreaching` and `AlarmActions` set to the topic.
2. `alertEmail` gives 1 email subscription; omitting it gives 0.
3. With `serviceName: "identity-service"` and id `Monitoring`, the logical IDs, topic name and alarm names equal the current IdentityServiceStack template.

## Acceptance Criteria

```gherkin
Scenario: ApiMonitoring synthesizes one topic and four not-breaching alarms
  Given ApiMonitoring constructed with serviceName "movie-ranking-v2", stage "prod", an API function, and an HTTP API
  When Ops asserts the template with Template.fromStack
  Then it contains 1 AWS::SNS::Topic named "movie-ranking-v2-alarms" and 4 AWS::CloudWatch::Alarm resources
  And every alarm uses a 5-minute period, TreatMissingData notBreaching, and the topic ARN as its alarm action
```

## Property Invariants
- Property tests per the strategy chosen in TASK-0001 (`fast-check` `fc.assert` or parameterized assertion matrix, ADR-0009): For random `serviceName`/`stage` values, every alarm name starts with the topic prefix and the non-prod suffix appears exactly once.

## Mutation Testing Scope
- `src/monitoring/**`

## Definition of Done
1. Blackbox `Template.fromStack` assertions and property tests pass via the public `src/index.ts` frontdoor (`npm test`), and the story's Gherkin scenarios pass via `uv run pytest`.
2. Mutation kill score `>= 80%` on the listed scope (or the documented TS mutation policy from TASK-0001).
3. `npm run typecheck`, `npm run check:dist` (rebuilt `dist/` committed), `uv run spec-ops health`, `uv run spec-ops health --architecture`, and `uv lock --check` pass.
4. Every new source and test file is under 400 lines (ADR-0002).
