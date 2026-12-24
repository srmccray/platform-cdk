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
exports.ApiMonitoring = exports.ALARM_PERIOD = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const cloudwatch = __importStar(require("aws-cdk-lib/aws-cloudwatch"));
const cloudwatchActions = __importStar(require("aws-cdk-lib/aws-cloudwatch-actions"));
const sns = __importStar(require("aws-cdk-lib/aws-sns"));
const snsSubscriptions = __importStar(require("aws-cdk-lib/aws-sns-subscriptions"));
const constructs_1 = require("constructs");
const core_1 = require("../core");
exports.ALARM_PERIOD = cdk.Duration.minutes(5);
/**
 * Uniform Lambda + HTTP API alarms (errors, throttles, p95 duration, API 5XX)
 * notifying one SNS topic. Missing data never alarms, so idle services stay quiet.
 */
class ApiMonitoring extends constructs_1.Construct {
    topic;
    alarms;
    constructor(scope, id, props) {
        super(scope, id);
        const serviceName = props.serviceName.trim();
        if (!serviceName)
            throw new Error("serviceName is required");
        const durationThresholdMs = props.durationThresholdMs ?? 20_000;
        const api5xxThreshold = props.api5xxThreshold ?? 5;
        for (const [k, v] of Object.entries({ durationThresholdMs, api5xxThreshold })) {
            if (!(Number.isFinite(v) && v > 0))
                throw new Error(`${k} must be a positive number`);
        }
        const { nameSuffix } = (0, core_1.resolveStage)(props.stage);
        const alarmPrefix = `${serviceName}${nameSuffix}`;
        this.topic = new sns.Topic(this, "AlertsTopic", {
            topicName: `${serviceName}-alarms${nameSuffix}`,
            ...(props.enforceSSL === false ? {} : { enforceSSL: true }),
        });
        if (props.alertEmail) {
            this.topic.addSubscription(new snsSubscriptions.EmailSubscription(props.alertEmail));
        }
        (0, core_1.suppressNagRules)(this.topic, [
            {
                id: "AwsSolutions-SNS2",
                reason: "Alarm notifications carry only alarm names and states; a customer-managed KMS key exceeds the idle cost target.",
            },
            ...(props.enforceSSL === false
                ? [{ id: "AwsSolutions-SNS3", reason: "Preserves the live identity-service topic during a zero-diff cutover; enable enforceSSL afterwards." }]
                : []),
        ]);
        const fn = props.apiFunction;
        const specs = [
            ["LambdaErrorsAlarm", "lambda-errors", fn.metricErrors({ period: exports.ALARM_PERIOD }), 1],
            ["LambdaThrottlesAlarm", "lambda-throttles", fn.metricThrottles({ period: exports.ALARM_PERIOD }), 1],
            [
                "LambdaDurationP95Alarm",
                "lambda-duration-p95",
                fn.metricDuration({ period: exports.ALARM_PERIOD, statistic: "p95" }),
                durationThresholdMs,
            ],
            [
                "HttpApi5xxAlarm",
                "api-5xx",
                new cloudwatch.Metric({
                    namespace: "AWS/ApiGateway",
                    metricName: "5XXError",
                    dimensionsMap: { ApiId: props.httpApi.apiId },
                    period: exports.ALARM_PERIOD,
                    statistic: "Sum",
                }),
                api5xxThreshold,
            ],
        ];
        const action = new cloudwatchActions.SnsAction(this.topic);
        this.alarms = specs.map(([alarmId, suffix, metric, threshold]) => {
            const alarm = new cloudwatch.Alarm(this, alarmId, {
                alarmName: `${alarmPrefix}-${suffix}`,
                metric,
                threshold,
                evaluationPeriods: 1,
                treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
            });
            alarm.addAlarmAction(action);
            return alarm;
        });
    }
}
exports.ApiMonitoring = ApiMonitoring;
