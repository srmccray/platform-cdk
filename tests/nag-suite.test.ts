import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import {
  ApiMonitoring,
  GitHubOidcRoleStack,
  createApiRepository,
  createContainerFunction,
  createScheduledInvocation,
  createEdgeRouting,
  createGitHubDeployRole,
  createGitHubPreflightRole,
  createSiteBucket,
  emitStandardOutputs,
} from "../src";
import { buildIdentityServiceStack, buildMovieRankingV2Stack } from "./support/consumers";
import { TEST_ENV, nagErrorsOf } from "./support/synth";

/** A new service using every exported construct with defaults and no custom domain. */
function projectThreeStack(): cdk.Stack {
  const stack = new cdk.Stack(new cdk.App(), "ProjectThreeStack", { env: TEST_ENV });
  const siteBucket = createSiteBucket(stack);
  const repository = createApiRepository(stack, { serviceName: "project-three" });
  const { fn, liveAlias } = createContainerFunction(stack, {
    serviceName: "project-three",
    code: { kind: "ecr", repository },
    ssmParameterPrefix: "/project-three/prod",
    allowSesSend: true,
  });
  const edge = createEdgeRouting(stack, { serviceName: "project-three", siteBucket, apiHandler: liveAlias });
  createScheduledInvocation(stack, { serviceName: "project-three", name: "nightly", target: liveAlias, expression: "cron(0 9 * * ? *)" });
  new ApiMonitoring(stack, "Monitoring", { serviceName: "project-three", apiFunction: fn, httpApi: edge.httpApi, alertEmail: "ops@example.com" });
  const common = { serviceName: "project-three", githubRepo: "example/project-three", stackNamePattern: stack.stackName };
  createGitHubDeployRole(stack, { ...common, ssmParameterPrefix: "/project-three/prod", targets: { kind: "resources", bucket: siteBucket, repository, fn, distributionId: edge.distribution.distributionId } });
  createGitHubPreflightRole(stack, common);
  emitStandardOutputs(stack, { siteBucket, distribution: edge.distribution, fn, repository, httpApi: edge.httpApi });
  return stack;
}

function oidcStack(): cdk.Stack {
  return new GitHubOidcRoleStack(new cdk.App(), "ProjectThreeOidcRoleStack", {
    env: TEST_ENV,
    serviceName: "project-three",
    githubRepo: "example/project-three",
    stackNamePrefix: "ProjectThreeStack",
    ssmParameterPrefix: "/project-three/prod",
  });
}

const STACKS: Record<string, () => cdk.Stack> = {
  ProjectThreeStack: projectThreeStack,
  ProjectThreeOidcRoleStack: oidcStack,
  MovieRankingV2Stack: () => buildMovieRankingV2Stack(),
  IdentityServiceStack: () => buildIdentityServiceStack(),
};

describe("cdk-nag AwsSolutions suite", () => {
  for (const [name, build] of Object.entries(STACKS)) {
    it(`${name}: zero unsuppressed AwsSolutions errors`, () => {
      assert.deepEqual(nagErrorsOf(build()), []);
    });
  }

  it("cdk-nag AwsSolutions checks pass with documented suppressions", () => {
    let count = 0;
    for (const build of Object.values(STACKS)) {
      assert.deepEqual(nagErrorsOf(build()), []);
      for (const [id, resource] of Object.entries(Template.fromStack(build()).toJSON().Resources as Record<string, { Metadata?: { cdk_nag?: { rules_to_suppress: { id: string; reason: string }[] } } }>)) {
        for (const rule of resource.Metadata?.cdk_nag?.rules_to_suppress ?? []) {
          count += 1;
          assert.match(rule.id, /^AwsSolutions-[A-Z0-9]+$/, id);
          assert.ok(rule.reason.length >= 10 && /^[\x20-\x7e]+$/.test(rule.reason), `${id} ${rule.id}`);
        }
      }
    }
    assert.ok(count > 0);
  });

  it("the default certificate is justified only when no custom domain is configured", () => {
    const rules = (stack: cdk.Stack) => JSON.stringify(Template.fromStack(stack).findResources("AWS::CloudFront::Distribution"));
    assert.ok(rules(projectThreeStack()).includes("AwsSolutions-CFR4"));
    assert.ok(!rules(buildMovieRankingV2Stack()).includes("AwsSolutions-CFR4"));
  });

  it("control: suppressions are scoped (an unrelated wildcard policy still fails)", () => {
    const stack = projectThreeStack();
    const role = new cdk.aws_iam.Role(stack, "Unrelated", { assumedBy: new cdk.aws_iam.ServicePrincipal("lambda.amazonaws.com") });
    role.addToPolicy(new cdk.aws_iam.PolicyStatement({ actions: ["s3:*"], resources: ["*"] }));
    assert.ok(nagErrorsOf(stack).some((f) => f.path.includes("Unrelated") && f.message.includes("AwsSolutions-IAM5")));
  });
});
