---
id: '0004'
title: "Emit parameterized Lambda and HTTP API alarms with SNS email notifications"
status: Accepted
created: 2026-12-23
persona: "Ops"
target_bc: "monitoring"
feature: "FEAT-MONI-04"
governing_prd: "PRD-0004"
scenarios:
  - "ApiMonitoring synthesizes one topic and four not-breaching alarms"
  - "Alert email subscription is optional"
  - "Identity-service names reproduce live monitoring resources"
---

# US-0004 — Emit parameterized Lambda and HTTP API alarms with SNS email notifications

## Governing PRD
- [`PRD-0004: API Monitoring Alarms and SNS Notifications`](../../product/accepted/prd-0004-api-monitoring-alarms-and-sns-notifications.md)

## User Story

**As** Ops,
**I want** a parameterized `ApiMonitoring` construct,
**So that** every service emits identical Lambda and HTTP API alarms with SNS email alerting, closing the drift where `movie-ranking-v2` has no alarms.

## Acceptance Criteria

```gherkin
Scenario: ApiMonitoring synthesizes one topic and four not-breaching alarms
  Given ApiMonitoring constructed with serviceName "movie-ranking-v2", stage "prod", an API function, and an HTTP API
  When Ops asserts the template with Template.fromStack
  Then it contains 1 AWS::SNS::Topic named "movie-ranking-v2-alarms" and 4 AWS::CloudWatch::Alarm resources
  And every alarm uses a 5-minute period, TreatMissingData notBreaching, and the topic ARN as its alarm action
```

```gherkin
Scenario: Alert email subscription is optional
  Given ApiMonitoring constructed once with alertEmail and once without
  When Ops synthesizes both templates
  Then the first contains exactly 1 email AWS::SNS::Subscription and the second contains 0
```

```gherkin
Scenario: Identity-service names reproduce live monitoring resources
  Given ApiMonitoring constructed with id "Monitoring" and serviceName "identity-service"
  When Ops synthesizes the template
  Then topic name, alarm names, and logical IDs match identity-service/infra/lib/monitoring.ts exactly
```
