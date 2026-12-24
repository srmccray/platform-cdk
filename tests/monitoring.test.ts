import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import * as fc from "fast-check";
import { ApiMonitoring, type ApiMonitoringProps, createApiRepository, createContainerFunction, createEdgeRouting, createSiteBucket } from "../src";
import { buildIdentityServiceStack } from "./support/consumers";
import { assertResourcesMatch, loadConsumerFixture } from "./support/parity";
import { TEST_ENV, nagErrorsOf } from "./support/synth";

function monitored(props: Partial<ApiMonitoringProps> = {}, stackId = "Mon") {
  const stack = new cdk.Stack(new cdk.App(), stackId, { env: TEST_ENV });
  const repository = createApiRepository(stack, { serviceName: "movie-ranking-v2" });
  const { fn, liveAlias } = createContainerFunction(stack, { serviceName: "movie-ranking-v2", code: { kind: "ecr", repository }, ssmParameterPrefix: "p" });
  const edge = createEdgeRouting(stack, { serviceName: "movie-ranking-v2", siteBucket: createSiteBucket(stack), apiHandler: liveAlias });
  new ApiMonitoring(stack, "Monitoring", { serviceName: "movie-ranking-v2", stage: "prod", apiFunction: fn, httpApi: edge.httpApi, ...props });
  return { stack, template: Template.fromStack(stack) };
}

describe("ApiMonitoring", () => {
  it("ApiMonitoring synthesizes one topic and four not-breaching alarms", () => {
    const { template } = monitored();
    template.resourceCountIs("AWS::SNS::Topic", 1);
    template.hasResourceProperties("AWS::SNS::Topic", { TopicName: "movie-ranking-v2-alarms" });
    template.resourceCountIs("AWS::CloudWatch::Alarm", 4);
    const topicId = Object.keys(template.findResources("AWS::SNS::Topic"))[0];
    for (const alarm of Object.values(template.findResources("AWS::CloudWatch::Alarm"))) {
      assert.equal(alarm.Properties.Period, 300);
      assert.equal(alarm.Properties.TreatMissingData, "notBreaching");
      assert.equal(alarm.Properties.ComparisonOperator, "GreaterThanOrEqualToThreshold");
      assert.deepEqual(alarm.Properties.AlarmActions, [{ Ref: topicId }]);
    }
    const names = Object.values(template.findResources("AWS::CloudWatch::Alarm")).map((a) => a.Properties.AlarmName).sort();
    assert.deepEqual(names, ["movie-ranking-v2-api-5xx", "movie-ranking-v2-lambda-duration-p95", "movie-ranking-v2-lambda-errors", "movie-ranking-v2-lambda-throttles"]);
  });

  it("Alert email subscription is optional", () => {
    const withEmail = monitored({ alertEmail: "ops@example.com" }).template;
    withEmail.resourceCountIs("AWS::SNS::Subscription", 1);
    withEmail.hasResourceProperties("AWS::SNS::Subscription", { Protocol: "email", Endpoint: "ops@example.com" });
    monitored().template.resourceCountIs("AWS::SNS::Subscription", 0);
  });

  it("Identity-service names reproduce live monitoring resources", () => {
    const template = Template.fromStack(buildIdentityServiceStack());
    const ids = Object.keys(loadConsumerFixture("IdentityServiceStack").Resources).filter((id) => id.startsWith("Monitoring"));
    assert.equal(ids.length, 6);
    assertResourcesMatch(template, "IdentityServiceStack", ids);
  });

  it("enforces TLS on the topic by default and passes cdk-nag", () => {
    const { template } = monitored();
    template.resourceCountIs("AWS::SNS::TopicPolicy", 1);
    assert.ok(JSON.stringify(template.findResources("AWS::SNS::TopicPolicy")).includes("aws:SecureTransport"));
    const { stack } = monitored({}, "NagMon");
    const errors = nagErrorsOf(stack).filter((e) => e.path.includes("Monitoring"));
    assert.deepEqual(errors, []);
  });

  it("alarm names share the prefix and the stage suffix appears exactly once", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z0-9-]{1,15}$/), fc.constantFrom("prod", "dev", "Staging", undefined), (svc, stage) => {
        const stack = new cdk.Stack(new cdk.App(), "P", { env: TEST_ENV });
        const fn = new cdk.aws_lambda.Function(stack, "F", {
          runtime: cdk.aws_lambda.Runtime.NODEJS_22_X,
          handler: "i.h",
          code: cdk.aws_lambda.Code.fromInline("x"),
        });
        const httpApi = new cdk.aws_apigatewayv2.HttpApi(stack, "Api");
        new ApiMonitoring(stack, "M", { serviceName: svc, stage, apiFunction: fn, httpApi });
        const t = Template.fromStack(stack);
        const suffix = !stage || stage === "prod" ? "" : `-${stage.toLowerCase()}`;
        const topic = Object.values(t.findResources("AWS::SNS::Topic"))[0].Properties.TopicName;
        assert.equal(topic, `${svc}-alarms${suffix}`);
        for (const a of Object.values(t.findResources("AWS::CloudWatch::Alarm"))) {
          const name: string = a.Properties.AlarmName;
          assert.ok(name.startsWith(`${svc}${suffix}-`), name);
          if (suffix) assert.equal(name.split(suffix).length - 1, 1, name);
        }
      }),
      { numRuns: 15 },
    );
  });

  it("rejects non-positive thresholds and blank service names", () => {
    assert.throws(() => monitored({ durationThresholdMs: 0 }), /positive/);
    assert.throws(() => monitored({ serviceName: " " }), /serviceName/);
  });
});
