# ADR-0009: CloudFormation Template Assertions and Property Testing

## Status
Accepted

## Date
2026-12-21

## Context
`platform-cdk` synthesizes CloudFormation IAM policies, S3 buckets, CloudFront distributions, HTTP API v2 routes, and CloudWatch alarms. Bugs in logical IDs or IAM ARNs can cause destructive CloudFormation replacements or broken deploys.

## Decision
1. Every CDK construct and factory function is verified via `aws-cdk-lib/assertions` (`Template.fromStack`) asserting exact logical IDs, resource properties, and IAM statements.
2. Input validation, ARN formatting, and logical-ID mapping helpers maintain Hypothesis `@given(...)` property tests or parameterized assertion matrices.

## Consequences
- **Positive**: Regressions in CloudFormation logical IDs or IAM actions fail fast offline during `npm test`.
- **Negative**: Requires updating snapshot/template assertions whenever intentional CloudFormation changes occur.
