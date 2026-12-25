import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as scheduler from "aws-cdk-lib/aws-scheduler";
import * as sqs from "aws-cdk-lib/aws-sqs";
import type { Construct } from "constructs";
/**
 * Validate an EventBridge Scheduler expression and return it unchanged:
 * `rate(n unit)` (n >= 1, singular unit only when n = 1), a 6-field `cron(...)`,
 * or a one-time `at(yyyy-mm-ddThh:mm:ss)`.
 */
export declare function validateScheduleExpression(expression: string): string;
/** `<serviceName>-<name>[-stage]`, sanitized to `[0-9A-Za-z-_.]` and at most 64 characters. */
export declare function scheduleNameFor(serviceName: string, name: string, stage?: string): string;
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
    readonly ids?: {
        readonly schedule?: string;
        readonly role?: string;
        readonly deadLetterQueue?: string;
    };
}
export interface ScheduledInvocationResult {
    readonly schedule: scheduler.CfnSchedule;
    readonly role: iam.Role;
    readonly deadLetterQueue?: sqs.Queue;
}
/**
 * EventBridge Scheduler schedule invoking a Lambda target with a JSON payload,
 * a retry policy and (by default) an SQS dead-letter queue. The scheduler role
 * is assumable only from this account and may invoke only `target`.
 */
export declare function createScheduledInvocation(scope: Construct, props: ScheduledInvocationProps): ScheduledInvocationResult;
