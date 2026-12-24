import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as fc from "fast-check";
import {
  buildDeployPolicyStatements,
  buildPreflightPolicyStatements,
  createGitHubDeployRole,
  createGitHubPreflightRole,
  githubSubjectPatterns,
  parseGitHubRepo,
} from "../src";
import { assertResourcesMatch, fixtureIdsOfType } from "./support/parity";
import { logicalIdsOfType, synth } from "./support/synth";

/** Mirror IdentityServiceStack's inline role wiring using only public factories. */
function identityStyleRoles(stack: cdk.Stack) {
  const bucket = new s3.Bucket(stack, "PortalBucket");
  const repository = new ecr.Repository(stack, "ApiRepository");
  const fn = new lambda.Function(stack, "ApiFunction", {
    runtime: lambda.Runtime.NODEJS_22_X,
    handler: "index.handler",
    code: lambda.Code.fromInline("exports.handler = async () => {};"),
  });
  const common = {
    serviceName: "identity-service",
    githubRepo: "srmccray/identity-service",
    stage: "prod",
    stackNamePattern: stack.stackName,
    legacyWildcardScopes: true,
  };
  createGitHubDeployRole(stack, {
    ...common,
    ssmParameterPrefix: "/identity-service/prod/",
    targets: {
      kind: "resources",
      bucket,
      repository,
      fn,
      distributionId: cdk.Fn.ref("Distribution830FAC52"),
    },
  });
  createGitHubPreflightRole(stack, common);
}

const MOVIE_COMMON = {
  serviceName: "movie-ranking-v2",
  githubRepo: "srmccray/movie-ranking-v2",
  stackNamePattern: "MovieRankingV2Stack*",
};

function movieStyleRoles(stack: cdk.Stack) {
  createGitHubDeployRole(stack, {
    ...MOVIE_COMMON,
    ssmParameterPrefix: "movie-ranking-v2/prod",
    targets: {
      kind: "patterns",
      bucketNamePattern: "movierankingv2stack-*",
      ecrRepoPattern: "movie-ranking-v2-api*",
      lambdaFunctionPattern: "movie-ranking-v2-api*",
    },
  });
  createGitHubPreflightRole(stack, MOVIE_COMMON);
}

const SCOPE = { account: "123456789012", region: "us-east-1", stackNamePattern: "Svc*" };

function statementsJson(statements: iam.PolicyStatement[]) {
  return statements.map((s) => s.toStatementJson() as Record<string, unknown>);
}

const asArray = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).map(String);

describe("oidc role factories", () => {
  it("Inline role factories preserve IdentityServiceStack logical IDs", () => {
    const { template } = synth(identityStyleRoles, "IdentityServiceStack");
    assert.deepEqual(logicalIdsOfType(template, "AWS::IAM::Role").filter((id) => id.startsWith("GitHub")), [
      "GitHubActionsDeployRoleA6F4AD3D",
      "GitHubActionsPreflightRole5E74EF33",  // spec-ops: ignore-secret (CloudFormation identifier)
    ]);
    const ids = fixtureIdsOfType("IdentityServiceStack", "AWS::IAM::Role", "AWS::IAM::Policy").filter((id) =>
      id.startsWith("GitHubActions"),
    );
    assert.equal(ids.length, 4);
    assertResourcesMatch(template, "IdentityServiceStack", ids);
  });

  it("pattern targets reproduce MovieRankingOidcRoleStack roles exactly", () => {
    const { template } = synth(movieStyleRoles);
    const ids = fixtureIdsOfType("MovieRankingOidcRoleStack", "AWS::IAM::Role", "AWS::IAM::Policy");
    assert.equal(ids.length, 4);
    assertResourcesMatch(template, "MovieRankingOidcRoleStack", ids);
  });

  it("grants no admin or service-wide wildcard actions", () => {
    for (const build of [identityStyleRoles, movieStyleRoles]) {
      const { template } = synth(build);
      for (const policy of Object.values(template.findResources("AWS::IAM::Policy"))) {
        for (const st of policy.Properties.PolicyDocument.Statement) {
          for (const action of asArray(st.Action)) {
            assert.ok(!/^(\*|iam:\*|[a-z0-9]+:\*)$/.test(action), `wildcard action ${action}`);
          }
          if (asArray(st.Resource).includes("*")) {
            assert.deepEqual(asArray(st.Action), ["ecr:GetAuthorizationToken"]);
          }
        }
      }
      assert.equal(JSON.stringify(template.toJSON()).includes("AdministratorAccess"), false);
    }
  });

  it("preflight role is read-only and can simulate the deploy role", () => {
    const actions = statementsJson(buildPreflightPolicyStatements(SCOPE, "svc")).flatMap((s) => asArray(s.Action));
    assert.ok(actions.includes("iam:SimulatePrincipalPolicy"));
    for (const a of actions) {
      assert.match(a, /:(Describe|Get|List|Simulate)|^sts:AssumeRole$/, a);
    }
  });

  it("trust policy matches only the configured repository", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,20}$/),
        fc.stringMatching(/^[a-z0-9][a-z0-9._-]{0,30}$/),
        (owner, name) => {
          const repo = `${owner}/${name}`;
          assert.deepEqual(githubSubjectPatterns(repo), [`repo:${repo}:*`, `repo:${owner}@*/${name}@*:*`]);
        },
      ),
    );
    for (const bad of ["", "owner", "a/b/c", "/repo", "owner/", "own er/x", "*/x"]) {
      assert.throws(() => parseGitHubRepo(bad), /owner\/name/, bad);
    }
  });

  it("deploy policy resources are always scoped to the provided inputs", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z][a-z0-9-]{2,20}$/),
        fc
          .tuple(fc.array(fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/), { minLength: 1, maxLength: 3 }), fc.boolean(), fc.boolean())
          .map(([segs, lead, trail]) => `${lead ? "/" : ""}${segs.join("/")}${trail ? "/" : ""}`),
        fc.boolean(),
        (svc, prefix, legacy) => {
          const scope = { ...SCOPE, legacyWildcardScopes: legacy };
          const st = statementsJson(
            buildDeployPolicyStatements(scope, prefix, {
              kind: "patterns",
              bucketNamePattern: `${svc}-*`,
              ecrRepoPattern: `${svc}-api*`,
              lambdaFunctionPattern: `${svc}-api*`,
            }),
          );
          for (const s of st) {
            for (const r of asArray(s.Resource)) {
              if (r === "*") continue;
              assert.ok(!r.includes("//"), r);
              const clean = prefix.replace(/^\/+|\/+$/g, "");
              assert.ok(
                r.includes(svc) ||
                  r.endsWith(`parameter/${clean}/*`) ||
                  r.includes("stack/Svc*/") ||
                  r.includes(":role/cdk-") ||
                  r.endsWith("distribution/*"),
                r,
              );
            }
          }
          const ssm = st.find((s) => asArray(s.Action).includes("ssm:GetParametersByPath"));
          assert.ok(asArray(ssm?.Resource)[0].endsWith(`parameter/${prefix.replace(/^\/+|\/+$/g, "")}/*`));
        },
      ),
      { numRuns: 50 },
    );
  });

  it("non-prod stages suffix role names and qualifier scopes CDK roles", () => {
    const { template } = synth((stack) => {
      createGitHubPreflightRole(stack, { ...MOVIE_COMMON, stage: "Dev", cdkQualifier: "abc123" });
    });
    template.hasResourceProperties("AWS::IAM::Role", { RoleName: "movie-ranking-v2-preflight-dev" });
    const json = JSON.stringify(template.toJSON());
    assert.ok(json.includes("cdk-abc123-lookup-role-123456789012-us-east-1"));  // spec-ops: ignore-secret (CloudFormation identifier)
    assert.ok(json.includes("cdk-bootstrap/abc123/*"));
  });
});
