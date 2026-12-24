import * as cdk from "aws-cdk-lib";
import type * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";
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
export declare const ALARM_PERIOD: cdk.Duration;
/**
 * Uniform Lambda + HTTP API alarms (errors, throttles, p95 duration, API 5XX)
 * notifying one SNS topic. Missing data never alarms, so idle services stay quiet.
 */
export declare class ApiMonitoring extends Construct {
    readonly topic: sns.Topic;
    readonly alarms: readonly cloudwatch.Alarm[];
    constructor(scope: Construct, id: string, props: ApiMonitoringProps);
}
