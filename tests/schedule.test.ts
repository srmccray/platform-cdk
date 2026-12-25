import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import { createApiRepository, createContainerFunction, createScheduledInvocation, scheduleNameFor, validateScheduleExpression } from "../src";
import { synth, synthWithNag } from "./support/synth";

function scheduledStack(stack: cdk.Stack, expression = "rate(1 hour)", extra: Partial<Parameters<typeof createScheduledInvocation>[1]> = {}) {
  const repository = createApiRepository(stack, { serviceName: "local-weather" });
  const { liveAlias } = createContainerFunction(stack, {
    serviceName: "local-weather",
    code: { kind: "ecr", repository },
    ssmParameterPrefix: "/local-weather/prod",
  });
  return createScheduledInvocation(stack, {
    serviceName: "local-weather",
    name: "collect-hourly",
    target: liveAlias,
    expression,
    payload: { job: "collect" },
    ...extra,
  });
}

const schedules = (template: ReturnType<typeof synth>["template"]) => Object.values(template.findResources("AWS::Scheduler::Schedule"));

const plural = (n: number, unit: string) => `rate(${n} ${unit}${n === 1 ? "" : "s"})`;
const units = fc.constantFrom("minute", "hour", "day");
const cronField = fc.constantFrom("0", "*", "15", "0/15", "?", "MON-FRI", "1,15", "L");
const validExpressions = fc.oneof(
  fc.tuple(fc.integer({ min: 1, max: 10_000 }), units).map(([n, u]) => plural(n, u)),
  fc.array(cronField, { minLength: 6, maxLength: 6 }).map((f) => `cron(${f.join(" ")})`),
  fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2099-12-31T23:59:59Z"), noInvalidDate: true }).map((d) => `at(${d.toISOString().slice(0, 19)})`),
);

describe("createScheduledInvocation", () => {
  it("Schedule targets the live alias, not $LATEST", () => {
    const { template } = synth((stack) => scheduledStack(stack));
    const [schedule] = schedules(template);
    assert.equal(schedules(template).length, 1);
    const props = schedule.Properties;
    assert.equal(props.Name, "local-weather-collect-hourly");
    assert.equal(props.ScheduleExpression, "rate(1 hour)");
    assert.equal(props.ScheduleExpressionTimezone, "UTC");
    assert.equal(props.State, "ENABLED");
    assert.deepEqual(props.FlexibleTimeWindow, { Mode: "OFF" });
    const [aliasId] = Object.keys(template.findResources("AWS::Lambda::Alias"));
    assert.deepEqual(props.Target.Arn, { Ref: aliasId });
    assert.equal(props.Target.Input, JSON.stringify({ job: "collect" }));
    assert.deepEqual(props.Target.RetryPolicy, { MaximumRetryAttempts: 2, MaximumEventAgeInSeconds: 3600 });
    const [dlqId] = Object.keys(template.findResources("AWS::SQS::Queue"));
    assert.deepEqual(props.Target.DeadLetterConfig, { Arn: { "Fn::GetAtt": [dlqId, "Arn"] } });

    const roles = template.findResources("AWS::IAM::Role", { Properties: { AssumeRolePolicyDocument: { Statement: [{ Principal: { Service: "scheduler.amazonaws.com" } }] } } });
    const [[roleId, role]] = Object.entries(roles);
    assert.deepEqual(role.Properties.AssumeRolePolicyDocument.Statement[0].Condition, { StringEquals: { "aws:SourceAccount": "123456789012" } });
    const policies = Object.values(template.findResources("AWS::IAM::Policy")).filter((p) => JSON.stringify(p.Properties.Roles).includes(roleId));
    const statements = policies.flatMap((p) => p.Properties.PolicyDocument.Statement);
    assert.deepEqual(statements.map((s) => s.Action), ["lambda:InvokeFunction", "sqs:SendMessage"]);
    assert.deepEqual(statements[0].Resource, { Ref: aliasId });
    assert.deepEqual(statements[1].Resource, { "Fn::GetAtt": [dlqId, "Arn"] });

    const queue = Object.values(template.findResources("AWS::SQS::Queue"))[0];
    assert.equal(queue.Properties.SqsManagedSseEnabled, true);
    assert.equal(queue.Properties.MessageRetentionPeriod, 1209600);
    assert.ok(JSON.stringify(template.findResources("AWS::SQS::QueuePolicy")).includes("aws:SecureTransport"));
  });

  it("Invalid schedule expressions fail at synth time", () => {
    for (const bad of ["rate(1 hours)", "rate(2 hour)", "rate(0 minutes)", "rate(5 weeks)", "cron(0 * * * *)", "cron(0 0 * * ? * *)", "at(2026-12-24)", "every hour", ""]) {
      assert.throws(() => synth((stack) => scheduledStack(stack, bad)), new RegExp(`invalid schedule expression: ${JSON.stringify(bad).replace(/[()*?]/g, "\\$&")}`));
    }
  });

  it("any valid expression yields exactly one schedule with that expression", () => {
    fc.assert(
      fc.property(validExpressions, (expression) => {
        assert.equal(validateScheduleExpression(expression), expression);
        const { template } = synth((stack) => scheduledStack(stack, expression));
        const all = schedules(template);
        assert.equal(all.length, 1);
        assert.equal(all[0].Properties.ScheduleExpression, expression);
      }),
      { numRuns: 25 },
    );
  });

  it("malformed rate and cron expressions are always rejected", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 500 }), units, fc.integer({ min: 1, max: 9 }).filter((n) => n !== 6), (n, unit, fields) => {
        assert.throws(() => validateScheduleExpression(`rate(${n} ${unit})`));
        assert.throws(() => validateScheduleExpression(`rate(1 ${unit}s)`));
        assert.throws(() => validateScheduleExpression(`cron(${Array(fields).fill("*").join(" ")})`));
      }),
    );
  });

  it("schedule names are bounded, sanitized, deterministic and stage-suffixed", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), fc.string({ minLength: 1, maxLength: 80 }), fc.constantFrom(undefined, "prod", "dev", "pr-12"), (service, name, stage) => {
        const result = scheduleNameFor(service, name, stage);
        assert.ok(result.length <= 64);
        assert.match(result, /^[0-9A-Za-z\-_.]*$/);
        assert.equal(scheduleNameFor(service, name, stage), result);
        if (stage && stage !== "prod") assert.ok(result.endsWith(`-${stage}`));
      }),
    );
    assert.equal(scheduleNameFor("local-weather", "poll alerts/15m", "dev"), "local-weather-poll-alerts-15m-dev");
  });

  it("options: flexible window, timezone, disabled, no DLQ and custom retry", () => {
    const { template } = synth((stack) =>
      scheduledStack(stack, "cron(0 6 * * ? *)", {
        timezone: "America/Los_Angeles",
        flexibleWindow: cdk.Duration.minutes(5),
        enabled: false,
        deadLetterQueue: false,
        retryAttempts: 0,
        maximumEventAge: cdk.Duration.minutes(5),
        stage: "dev",
      }),
    );
    const props = schedules(template)[0].Properties;
    assert.equal(props.Name, "local-weather-collect-hourly-dev");
    assert.equal(props.ScheduleExpressionTimezone, "America/Los_Angeles");
    assert.deepEqual(props.FlexibleTimeWindow, { Mode: "FLEXIBLE", MaximumWindowInMinutes: 5 });
    assert.equal(props.State, "DISABLED");
    assert.equal(props.Target.DeadLetterConfig, undefined);
    assert.deepEqual(props.Target.RetryPolicy, { MaximumRetryAttempts: 0, MaximumEventAgeInSeconds: 300 });
    assert.equal(Object.keys(template.findResources("AWS::SQS::Queue")).length, 0);
  });

  it("rejects out-of-range retry settings", () => {
    assert.throws(() => synth((s) => scheduledStack(s, "rate(1 hour)", { retryAttempts: 186 })), /retryAttempts/);
    assert.throws(() => synth((s) => scheduledStack(s, "rate(1 hour)", { retryAttempts: 1.5 })), /retryAttempts/);
    assert.throws(() => synth((s) => scheduledStack(s, "rate(1 hour)", { maximumEventAge: cdk.Duration.seconds(59) })), /maximumEventAge/);
    assert.throws(() => synth((s) => scheduledStack(s, "rate(1 hour)", { maximumEventAge: cdk.Duration.hours(25) })), /maximumEventAge/);
  });

  it("two schedules on one alias get distinct logical IDs, names and roles", () => {
    const { template } = synth((stack) => {
      const repository = createApiRepository(stack, { serviceName: "local-weather" });
      const { liveAlias } = createContainerFunction(stack, { serviceName: "local-weather", code: { kind: "ecr", repository }, ssmParameterPrefix: "/local-weather/prod" });
      createScheduledInvocation(stack, { serviceName: "local-weather", name: "collect-hourly", target: liveAlias, expression: "rate(1 hour)" });
      createScheduledInvocation(stack, { serviceName: "local-weather", name: "poll-alerts", target: liveAlias, expression: "rate(15 minutes)", payload: { job: "alerts" } });
    });
    const ids = Object.keys(template.findResources("AWS::Scheduler::Schedule"));
    assert.deepEqual(ids, ["CollectHourlySchedule", "PollAlertsSchedule"]);
    assert.deepEqual(schedules(template).map((s) => s.Properties.Name), ["local-weather-collect-hourly", "local-weather-poll-alerts"]);
    assert.equal(schedules(template)[0].Properties.Target.Input, "{}");
    assert.equal(Object.keys(template.findResources("AWS::SQS::Queue")).length, 2);
  });

  it("a scheduled stack passes cdk-nag with only the documented DLQ suppression", () => {
    const { nagErrors, template } = synthWithNag((stack) => scheduledStack(stack));
    assert.deepEqual(nagErrors, []);
    const [queue] = Object.values(template.findResources("AWS::SQS::Queue"));
    assert.deepEqual(queue.Metadata.cdk_nag.rules_to_suppress.map((r: { id: string }) => r.id), ["AwsSolutions-SQS3"]);
  });
});
