import * as cdk from "aws-cdk-lib";
import type * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import { Construct } from "constructs";
import { resolveStage, suppressNagRules } from "../core";

export interface ApiMonitoringProps {
  /** Service slug: topic `<serviceName>-alarms[-stage]`, alarms `<serviceName>[-stage]-*`. */
  readonly serviceName: string;
  readonly stage?: string;
  readonly apiFunction: lambda.IFunction;
  readonly httpApi: apigwv2.IHttpApi;
  /** Optional email subscription for alarm notifications. */
  readonly alertEmail?: string;
  /** p95 duration alarm threshold. Default 20 000 ms. */
  readonly durationThresholdMs?: number;
  /** HTTP API 5XX count per 5 minutes. Default 5. */
  readonly api5xxThreshold?: number;
  /**
   * Add a topic policy denying non-TLS publishes. Default `true`;
   * identity-service's live topic has none (`false` keeps its cutover zero-diff).
   */
  readonly enforceSSL?: boolean;
}

export const ALARM_PERIOD = cdk.Duration.minutes(5);

/**
 * Uniform Lambda + HTTP API alarms (errors, throttles, p95 duration, API 5XX)
 * notifying one SNS topic. Missing data never alarms, so idle services stay quiet.
 */
export class ApiMonitoring extends Construct {
  public readonly topic: sns.Topic;
  public readonly alarms: readonly cloudwatch.Alarm[];

  constructor(scope: Construct, id: string, props: ApiMonitoringProps) {
    super(scope, id);
    const serviceName = props.serviceName.trim();
    if (!serviceName) throw new Error("serviceName is required");
    const durationThresholdMs = props.durationThresholdMs ?? 20_000;
    const api5xxThreshold = props.api5xxThreshold ?? 5;
    for (const [k, v] of Object.entries({ durationThresholdMs, api5xxThreshold })) {
      if (!(Number.isFinite(v) && v > 0)) throw new Error(`${k} must be a positive number`);
    }
    const { nameSuffix } = resolveStage(props.stage);
    const alarmPrefix = `${serviceName}${nameSuffix}`;

    this.topic = new sns.Topic(this, "AlertsTopic", {
      topicName: `${serviceName}-alarms${nameSuffix}`,
      ...(props.enforceSSL === false ? {} : { enforceSSL: true }),
    });
    if (props.alertEmail) {
      this.topic.addSubscription(new snsSubscriptions.EmailSubscription(props.alertEmail));
    }
    suppressNagRules(this.topic, [
      {
        id: "AwsSolutions-SNS2",
        reason: "Alarm notifications carry only alarm names and states; a customer-managed KMS key exceeds the idle cost target.",
      },
      ...(props.enforceSSL === false
        ? [{ id: "AwsSolutions-SNS3", reason: "Preserves the live identity-service topic during a zero-diff cutover; enable enforceSSL afterwards." }]
        : []),
    ]);

    const fn = props.apiFunction;
    const specs: [string, string, cloudwatch.IMetric, number][] = [
      ["LambdaErrorsAlarm", "lambda-errors", fn.metricErrors({ period: ALARM_PERIOD }), 1],
      ["LambdaThrottlesAlarm", "lambda-throttles", fn.metricThrottles({ period: ALARM_PERIOD }), 1],
      [
        "LambdaDurationP95Alarm",
        "lambda-duration-p95",
        fn.metricDuration({ period: ALARM_PERIOD, statistic: "p95" }),
        durationThresholdMs,
      ],
      [
        "HttpApi5xxAlarm",
        "api-5xx",
        new cloudwatch.Metric({
          namespace: "AWS/ApiGateway",
          metricName: "5XXError",
          dimensionsMap: { ApiId: props.httpApi.apiId },
          period: ALARM_PERIOD,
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
