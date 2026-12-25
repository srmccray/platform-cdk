"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateScheduleExpression = validateScheduleExpression;
exports.scheduleNameFor = scheduleNameFor;
exports.createScheduledInvocation = createScheduledInvocation;
const cdk = __importStar(require("aws-cdk-lib"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const scheduler = __importStar(require("aws-cdk-lib/aws-scheduler"));
const sqs = __importStar(require("aws-cdk-lib/aws-sqs"));
const core_1 = require("../core");
const RATE = /^rate\((\d+) (minute|minutes|hour|hours|day|days)\)$/;
const CRON = /^cron\(([^()]+)\)$/;
const AT = /^at\(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\)$/;
const NAME_LIMIT = 64;
/**
 * Validate an EventBridge Scheduler expression and return it unchanged:
 * `rate(n unit)` (n >= 1, singular unit only when n = 1), a 6-field `cron(...)`,
 * or a one-time `at(yyyy-mm-ddThh:mm:ss)`.
 */
function validateScheduleExpression(expression) {
    const rate = RATE.exec(expression);
    if (rate) {
        const amount = Number(rate[1]);
        const singular = !rate[2].endsWith("s");
        if (amount >= 1 && singular === (amount === 1))
            return expression;
    }
    else if (CRON.test(expression)) {
        if (CRON.exec(expression)[1].trim().split(/\s+/).length === 6)
            return expression;
    }
    else if (AT.test(expression)) {
        return expression;
    }
    throw new Error(`invalid schedule expression: ${JSON.stringify(expression)}`);
}
/** `<serviceName>-<name>[-stage]`, sanitized to `[0-9A-Za-z-_.]` and at most 64 characters. */
function scheduleNameFor(serviceName, name, stage) {
    const { nameSuffix } = (0, core_1.resolveStage)(stage);
    const base = `${serviceName}-${name}`.replace(/[^0-9A-Za-z\-_.]/g, "-");
    return `${base.slice(0, NAME_LIMIT - nameSuffix.length)}${nameSuffix}`;
}
function pascal(name) {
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
function createScheduledInvocation(scope, props) {
    const expression = validateScheduleExpression(props.expression);
    const retryAttempts = props.retryAttempts ?? 2;
    if (!Number.isInteger(retryAttempts) || retryAttempts < 0 || retryAttempts > 185) {
        throw new Error("retryAttempts must be an integer from 0 to 185");
    }
    const maxAge = (props.maximumEventAge ?? cdk.Duration.hours(1)).toSeconds();
    if (maxAge < 60 || maxAge > 86400)
        throw new Error("maximumEventAge must be between 60 seconds and 24 hours");
    const stack = cdk.Stack.of(scope);
    const prefix = pascal(props.name);
    const role = new iam.Role(scope, props.ids?.role ?? `${prefix}ScheduleRole`, {
        assumedBy: new iam.ServicePrincipal("scheduler.amazonaws.com", {
            conditions: { StringEquals: { "aws:SourceAccount": stack.account } },
        }),
        description: `EventBridge Scheduler role for ${scheduleNameFor(props.serviceName, props.name, props.stage)}`,
    });
    role.addToPolicy(new iam.PolicyStatement({ actions: ["lambda:InvokeFunction"], resources: [props.target.functionArn] }));
    let deadLetterQueue;
    if (props.deadLetterQueue ?? true) {
        deadLetterQueue = new sqs.Queue(scope, props.ids?.deadLetterQueue ?? `${prefix}ScheduleDlq`, {
            encryption: sqs.QueueEncryption.SQS_MANAGED,
            enforceSSL: true,
            retentionPeriod: cdk.Duration.days(14),
        });
        role.addToPolicy(new iam.PolicyStatement({ actions: ["sqs:SendMessage"], resources: [deadLetterQueue.queueArn] }));
        (0, core_1.suppressNagRules)(deadLetterQueue, [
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
