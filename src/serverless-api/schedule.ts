import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as scheduler from "aws-cdk-lib/aws-scheduler";
import * as sqs from "aws-cdk-lib/aws-sqs";
import type { Construct } from "constructs";
import { resolveStage, suppressNagRules } from "../core";

const RATE = /^rate\((\d+) (minute|minutes|hour|hours|day|days)\)$/;
const CRON = /^cron\(([^()]+)\)$/;
const AT = /^at\(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\)$/;
const NAME_LIMIT = 64;

/**
 * Validate an EventBridge Scheduler expression and return it unchanged:
 * `rate(n unit)` (n >= 1, singular unit only when n = 1), a 6-field `cron(...)`,
 * or a one-time `at(yyyy-mm-ddThh:mm:ss)`.
 */
export function validateScheduleExpression(expression: string): string {
  const rate = RATE.exec(expression);
  if (rate) {
    const amount = Number(rate[1]);
    const singular = !rate[2].endsWith("s");
    if (amount >= 1 && singular === (amount === 1)) return expression;
  } else if (CRON.test(expression)) {
    if (CRON.exec(expression)![1].trim().split(/\s+/).length === 6) return expression;
  } else if (AT.test(expression)) {
    return expression;
  }
  throw new Error(`invalid schedule expression: ${JSON.stringify(expression)}`);
}

/** `<serviceName>-<name>[-stage]`, sanitized to `[0-9A-Za-z-_.]` and at most 64 characters. */
export function scheduleNameFor(serviceName: string, name: string, stage?: string): string {
  const { nameSuffix } = resolveStage(stage);
  const base = `${serviceName}-${name}`.replace(/[^0-9A-Za-z\-_.]/g, "-");
  return `${base.slice(0, NAME_LIMIT - nameSuffix.length)}${nameSuffix}`;
}

export interface ScheduledInvocationProps {
  readonly serviceName: string;
  readonly stage?: string;
  /** Short purpose, e.g. `collect-hourly`; becomes part of the schedule name. */
  readonly name: string;
  /** Usually the `liveAlias` from `createContainerFunction`, never `$LATEST`. */
  readonly target: lambda.IFunction;
  /** `rate(...)`, `cron(...)` or `at(...)`; validated at synth time. */
  readonly expression: string;
  /** JSON payload delivered as the invocation event. Default `{}`. */
  readonly payload?: Record<string, unknown>;
  /** IANA timezone for `cron`/`at`. Default `UTC`. */
  readonly timezone?: string;
  /** Flexible time window. Default off (exact time). */
  readonly flexibleWindow?: cdk.Duration;
  /** Default 2. */
  readonly retryAttempts?: number;
  /** Default 1 hour (60 s to 24 h). */
  readonly maximumEventAge?: cdk.Duration;
  /** Default `true`: create an SSE, TLS-only SQS dead-letter queue kept for 14 days. */
  readonly deadLetterQueue?: boolean;
  /** Default `true`. */
  readonly enabled?: boolean;
  /** Construct IDs. Defaults `<Name>Schedule`, `<Name>ScheduleRole`, `<Name>ScheduleDlq`. */
  readonly ids?: { readonly schedule?: string; readonly role?: string; readonly deadLetterQueue?: string };
}

export interface ScheduledInvocationResult {
  readonly schedule: scheduler.CfnSchedule;
  readonly role: iam.Role;
  readonly deadLetterQueue?: sqs.Queue;
}

function pascal(name: string): string {
  return name
    .split(/[^0-9A-Za-z]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
}

/**
 * EventBridge Scheduler schedule invoking a Lambda target with a JSON payload,
 * a retry policy and (by default) an SQS dead-letter queue. The scheduler role
 * is assumable only from this account and may invoke only `target`.
 */
export function createScheduledInvocation(scope: Construct, props: ScheduledInvocationProps): ScheduledInvocationResult {
  const expression = validateScheduleExpression(props.expression);
  const retryAttempts = props.retryAttempts ?? 2;
  if (!Number.isInteger(retryAttempts) || retryAttempts < 0 || retryAttempts > 185) {
    throw new Error("retryAttempts must be an integer from 0 to 185");
  }
  const maxAge = (props.maximumEventAge ?? cdk.Duration.hours(1)).toSeconds();
  if (maxAge < 60 || maxAge > 86400) throw new Error("maximumEventAge must be between 60 seconds and 24 hours");
  const stack = cdk.Stack.of(scope);
  const prefix = pascal(props.name);
  const role = new iam.Role(scope, props.ids?.role ?? `${prefix}ScheduleRole`, {
    assumedBy: new iam.ServicePrincipal("scheduler.amazonaws.com", {
      conditions: { StringEquals: { "aws:SourceAccount": stack.account } },
    }),
    description: `EventBridge Scheduler role for ${scheduleNameFor(props.serviceName, props.name, props.stage)}`,
  });
  role.addToPolicy(new iam.PolicyStatement({ actions: ["lambda:InvokeFunction"], resources: [props.target.functionArn] }));
  let deadLetterQueue: sqs.Queue | undefined;
  if (props.deadLetterQueue ?? true) {
    deadLetterQueue = new sqs.Queue(scope, props.ids?.deadLetterQueue ?? `${prefix}ScheduleDlq`, {
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
      retentionPeriod: cdk.Duration.days(14),
    });
    role.addToPolicy(new iam.PolicyStatement({ actions: ["sqs:SendMessage"], resources: [deadLetterQueue.queueArn] }));
    suppressNagRules(deadLetterQueue, [
      { id: "AwsSolutions-SQS3", reason: "This queue is itself the dead-letter queue for the schedule's failed invocations." },
    ]);
  }
  const window = props.flexibleWindow;
  const schedule = new scheduler.CfnSchedule(scope, props.ids?.schedule ?? `${prefix}Schedule`, {
    name: scheduleNameFor(props.serviceName, props.name, props.stage),
    scheduleExpression: expression,
    scheduleExpressionTimezone: props.timezone ?? "UTC",
    state: (props.enabled ?? true) ? "ENABLED" : "DISABLED",
    flexibleTimeWindow: window
      ? { mode: "FLEXIBLE", maximumWindowInMinutes: Math.max(1, Math.round(window.toMinutes({ integral: false }))) }
      : { mode: "OFF" },
    target: {
      arn: props.target.functionArn,
      roleArn: role.roleArn,
      input: JSON.stringify(props.payload ?? {}),
      retryPolicy: { maximumRetryAttempts: retryAttempts, maximumEventAgeInSeconds: maxAge },
      ...(deadLetterQueue ? { deadLetterConfig: { arn: deadLetterQueue.queueArn } } : {}),
    },
  });
  return { schedule, role, deadLetterQueue };
}
