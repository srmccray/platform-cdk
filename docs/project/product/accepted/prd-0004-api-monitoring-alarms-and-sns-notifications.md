---
id: '0004'
title: API Monitoring Alarms and SNS Notifications
status: Accepted
created: 2026-12-21
target_persona: Ops
component: monitoring
---

# PRD-0004 — API Monitoring Alarms and SNS Notifications

## Who this is for

- **Ops**: Needs uniform CloudWatch Lambda and HTTP API alarms with SNS email alerting across `identity-service`, `movie-ranking-v2`, and Project #3.

## What the person cannot do today

- `ApiMonitoring` (`identity-service/infra/lib/monitoring.ts`) hardcodes `identity-service` alarm/topic prefixes and was never added to `movie-ranking-v2`.

## What good looks like

1. Export a parameterized `ApiMonitoring` construct in `src/monitoring/` accepting `serviceName`, `stage`, `apiFunction`, `httpApi`, optional `alertEmail`, and optional `durationThresholdMs` (default `20_000`).
2. Provision an SNS topic (`<serviceName>-alarms[-<stage>]`) with optional email subscription, plus 4 CloudWatch alarms (`lambda-errors >= 1`, `lambda-throttles >= 1`, `lambda-duration-p95 >= threshold`, `api-5xx >= 5` over 5-minute periods) using `TreatMissingData.NOT_BREACHING`.

## What this does not do

- Provision third-party PagerDuty/Slack webhook integrations or custom CloudWatch dashboards.

## Checkable Outcomes

1. `Template.fromStack` verifies `ApiMonitoring` synthesizes 1 `AWS::SNS::Topic` and 4 `AWS::CloudWatch::Alarm` resources wired to the topic ARN with `TreatMissingData: notBreaching`.
2. Providing `alertEmail` adds 1 `AWS::SNS::Subscription` with `Protocol: email`, and omitting `alertEmail` synthesizes 0 subscriptions.
3. Passing `serviceName: "identity-service"` produces identical topic/alarm names and logical IDs to `identity-service/infra/lib/monitoring.ts`.

## Linked User Stories

- [`US-0004`: Emit parameterized Lambda and HTTP API alarms with SNS email notifications](../../user_stories/accepted/us-0004-emit-parameterized-lambda-and-http-api-alarms-with.md)

## Implementing Backlog Tasks

- [`TASK-0010`: Parameterized ApiMonitoring construct with SNS topic and four CloudWatch alarms](../../backlog/complete/0010-parameterized-apimonitoring-construct-with-sns-top.md)
- [`TASK-0014`: Execute movie-ranking-v2 zero-replacement cutover onto SHA-pinned platform-cdk](../../backlog/proposed/0014-execute-movie-ranking-v2-zero-replacement-cutover-.md)
