import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import * as fc from "fast-check";
import {
  GitHubOidcRoleStack,
  type GitHubOidcRoleStackProps,
  buildPreflightPolicyStatements,
  suppressNagRules,
} from "../src";
import { assertTemplateMatches } from "./support/parity";
import { TEST_ENV, nagErrorsOf } from "./support/synth";

const MOVIE_PROPS: GitHubOidcRoleStackProps = {
  serviceName: "movie-ranking-v2",
  githubRepo: "srmccray/movie-ranking-v2",
  stackNamePrefix: "MovieRankingV2Stack",
  ssmParameterPrefix: "movie-ranking-v2/prod",
  env: TEST_ENV,
};

function build(props: GitHubOidcRoleStackProps = MOVIE_PROPS) {
  const stack = new GitHubOidcRoleStack(new cdk.App(), "MovieRankingOidcRoleStack", props);
  return { stack, template: Template.fromStack(stack) };
}

const asArray = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).map(String);

describe("GitHubOidcRoleStack", () => {
  it("Standalone GitHubOidcRoleStack emits least-privilege deploy and preflight roles", () => {
    const { template } = build();
    template.resourceCountIs("AWS::IAM::Role", 2);
    template.resourceCountIs("AWS::IAM::Policy", 2);
    for (const role of Object.values(template.findResources("AWS::IAM::Role"))) {
      const [st] = role.Properties.AssumeRolePolicyDocument.Statement;
      assert.equal(st.Principal.Federated, "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com");
      assert.equal(st.Condition.StringEquals["token.actions.githubusercontent.com:aud"], "sts.amazonaws.com");
      assert.ok(st.Condition.StringLike["token.actions.githubusercontent.com:sub"].includes("repo:srmccray/movie-ranking-v2:*"));
    }
    const policies = template.findResources("AWS::IAM::Policy");
    const actionsOf = (prefix: string) =>
      Object.entries(policies)
        .filter(([id]) => id.startsWith(prefix))
        .flatMap(([, p]) => p.Properties.PolicyDocument.Statement.flatMap((s: { Action: unknown }) => asArray(s.Action)));
    const deploy = actionsOf("GitHubActionsDeployRole");
    for (const a of ["s3:PutObject", "ecr:PutImage", "cloudfront:CreateInvalidation", "lambda:UpdateAlias", "ssm:GetParametersByPath", "cloudformation:DescribeStacks", "sts:AssumeRole"]) {
      assert.ok(deploy.includes(a), a);
    }
    assert.ok(actionsOf("GitHubActionsPreflightRole").includes("iam:SimulatePrincipalPolicy"));
    const all = [...deploy, ...actionsOf("GitHubActionsPreflightRole")];
    assert.ok(!all.some((a) => a === "*" || a === "iam:*"));
    assert.equal(JSON.stringify(template.toJSON()).includes("AdministratorAccess"), false);
    assert.deepEqual(Object.keys(template.toJSON().Outputs).sort(), ["DeployRoleArn", "PreflightRoleArn"]);
  });

  it("reproduces the live MovieRankingOidcRoleStack template exactly", () => {
    assertTemplateMatches(build().template, "MovieRankingOidcRoleStack");
  });

  it("passes cdk-nag AwsSolutions checks with documented suppressions", () => {
    const stack = new GitHubOidcRoleStack(new cdk.App(), "NagOidc", MOVIE_PROPS);
    assert.deepEqual(nagErrorsOf(stack), []);
  });

  it("control: the same roles without suppressions do raise AwsSolutions-IAM5", () => {
    const stack = new cdk.Stack(new cdk.App(), "Unsuppressed", { env: TEST_ENV });
    const role = new cdk.aws_iam.Role(stack, "Raw", { assumedBy: new cdk.aws_iam.AccountRootPrincipal() });
    for (const st of buildPreflightPolicyStatements({ account: stack.account, region: stack.region, stackNamePattern: "MovieRankingV2Stack*" }, "movie-ranking-v2")) role.addToPolicy(st);
    assert.ok(nagErrorsOf(stack).some((f) => f.message.includes("AwsSolutions-IAM5")));
  });

  it("defaults bucket pattern to the lowercased stack prefix and always emits both outputs", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Z][A-Za-z0-9]{2,20}$/), (prefix) => {
        const { template } = build({ ...MOVIE_PROPS, stackNamePrefix: prefix });
        const json = JSON.stringify(template.toJSON());
        assert.ok(json.includes(`arn:aws:s3:::${prefix.toLowerCase()}-*`));
        assert.ok(json.includes(`stack/${prefix}*/*`));
        assert.deepEqual(Object.keys(template.toJSON().Outputs).sort(), ["DeployRoleArn", "PreflightRoleArn"]);
      }),
      { numRuns: 15 },
    );
  });

  it("rejects nag suppressions without a meaningful reason", () => {
    const stack = new cdk.Stack(new cdk.App(), "S");
    assert.throws(() => suppressNagRules(stack, [{ id: "AwsSolutions-IAM5", reason: "ok" }]), /reason/);
  });
});
