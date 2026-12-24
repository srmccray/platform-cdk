import * as assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as logs from "aws-cdk-lib/aws-logs";
import * as fc from "fast-check";
import { createApiRepository, createContainerFunction, dockerAssetExcludes } from "../src";
import { assertResourcesMatch, fixtureIdsOfType } from "./support/parity";
import { synth } from "./support/synth";

const DOCKER_DIR = join(__dirname, "fixtures", "docker-app");

function movieFunction(stack: cdk.Stack) {
  const repository = createApiRepository(stack, { serviceName: "movie-ranking-v2", lambdaFunctionNamePattern: false });
  return createContainerFunction(stack, {
    serviceName: "movie-ranking-v2",
    code: { kind: "ecr", repository, tagOrDigest: "latest" },
    logging: { kind: "log-group", retention: logs.RetentionDays.TWO_WEEKS },
    timeout: cdk.Duration.seconds(15),
    retainVersions: true,
    environment: { APP_ENV: "production", SSM_PARAMETER_PREFIX: "/movie-ranking-v2/prod/" },
    ssmParameterPrefix: "/movie-ranking-v2/prod/",
    lambdaServicePullPattern: "movie-ranking-v2-api*",
  });
}

function identityFunction(stack: cdk.Stack) {
  const repository = createApiRepository(stack, { serviceName: "identity-service", lambdaFunctionNamePattern: "*" });
  return createContainerFunction(stack, {
    serviceName: "identity-service",
    functionName: "identity-service-api-img",
    code: { kind: "asset", directory: DOCKER_DIR, exclude: dockerAssetExcludes("portal", "portal/**") },
    repository,
    logging: { kind: "retention", retention: logs.RetentionDays.ONE_MONTH },
    environment: {
      SSM_PARAMETER_PREFIX: "/identity-service/prod/",
      USE_NULL_POOL: "true",
      COOKIE_SECURE: "true",
      ISSUER: "https://auth.stephenmccray.com",
      CORS_ORIGINS: JSON.stringify(["https://movies.stephenmccray.com", "https://auth.stephenmccray.com"]),
    },
    ssmParameterPrefix: "/identity-service/prod/",
    ssmActions: ["ssm:GetParametersByPath", "ssm:GetParameters"],
    allowSesSend: true,
  });
}

describe("createContainerFunction", () => {
  it("ARM64 container Lambda synthesizes from an image asset or an ECR tag behind a live alias", () => {
    for (const build of [movieFunction, identityFunction]) {
      const { template } = synth(build);
      const fn = Object.values(template.findResources("AWS::Lambda::Function")).find((f) => f.Properties.PackageType === "Image");
      assert.ok(fn);
      assert.deepEqual(fn.Properties.Architectures, ["arm64"]);
      assert.deepEqual(fn.Properties.TracingConfig, { Mode: "Active" });
      assert.equal(fn.Properties.VpcConfig, undefined);
      const alias = Object.entries(template.findResources("AWS::Lambda::Alias"));
      assert.equal(alias.length, 1);
      assert.ok(alias[0][0].startsWith("LiveAlias"));
      assert.equal(alias[0][1].Properties.Name, "live");
      assert.ok(alias[0][1].Properties.FunctionVersion["Fn::GetAtt"][0].startsWith("ApiFunctionCurrentVersion"));
      const ssm = JSON.stringify(template.findResources("AWS::IAM::Policy")).match(/arn:aws:ssm:[^"]+/g);
      assert.ok(ssm && ssm.every((a) => /parameter\/(movie-ranking-v2|identity-service)\/prod\/\*$/.test(a)), String(ssm));
    }
  });

  it("reproduces movie-ranking-v2's function, version, alias, log group, role and repository exactly", () => {
    const { template } = synth(movieFunction, "MovieRankingV2Stack");
    const ids = fixtureIdsOfType(
      "MovieRankingV2Stack",
      "AWS::Lambda::Function",
      "AWS::Lambda::Version",
      "AWS::Lambda::Alias",
      "AWS::Logs::LogGroup",
      "AWS::ECR::Repository",
    ).filter((id) => !id.startsWith("CustomS3AutoDelete"));
    assertResourcesMatch(template, "MovieRankingV2Stack", [...ids, "ApiFunctionServiceRole52B9747B", "ApiFunctionServiceRoleDefaultPolicy20A32B8D"]);  // spec-ops: ignore-secret (CloudFormation logical IDs)
  });

  it("reproduces identity-service's function, role, log retention and repository exactly", () => {
    const { template } = synth(identityFunction, "IdentityServiceStack");
    const logRetention = fixtureIdsOfType("IdentityServiceStack", "AWS::IAM::Role", "AWS::IAM::Policy", "AWS::Lambda::Function", "Custom::LogRetention").filter(
      (id) => id.includes("LogRetention"),
    );
    assert.equal(logRetention.length, 4);
    assertResourcesMatch(template, "IdentityServiceStack", [
      "ApiFunctionCE271BD4",
      "ApiFunctionServiceRole52B9747B",
      "ApiFunctionServiceRoleDefaultPolicy20A32B8D",  // spec-ops: ignore-secret (CloudFormation logical IDs)
      "ApiRepositoryB8378B43",
      ...logRetention,
    ]);
  });

  it("SSM policy resource is always the cleaned prefix and never contains //", () => {
    fc.assert(
      fc.property(
        fc
          .tuple(fc.array(fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/), { minLength: 1, maxLength: 3 }), fc.boolean(), fc.boolean())
          .map(([segs, a, b]) => `${a ? "/" : ""}${segs.join("/")}${b ? "/" : ""}`),
        (prefix) => {
          const { template } = synth((stack) => {
            const repository = createApiRepository(stack, { serviceName: "svc" });
            createContainerFunction(stack, { serviceName: "svc", code: { kind: "ecr", repository }, ssmParameterPrefix: prefix });
          });
          const arns = JSON.stringify(template.findResources("AWS::IAM::Policy")).match(/arn:aws:ssm:[^"]+/g) ?? [];
          const clean = prefix.replace(/^\/+|\/+$/g, "");
          assert.deepEqual(arns, [`arn:aws:ssm:us-east-1:123456789012:parameter/${clean}/*`]);
          assert.ok(!arns[0]?.includes("//"));
        },
      ),
      { numRuns: 15 },
    );
  });

  it("defaults: log group with two-week retention, 512 MB, 30 s, latest tag, stage-suffixed name", () => {
    const { template } = synth((stack) => {
      const repository = createApiRepository(stack, { serviceName: "svc", stage: "dev" });
      createContainerFunction(stack, { serviceName: "svc", stage: "dev", code: { kind: "ecr", repository }, ssmParameterPrefix: "svc/dev" });
    });
    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 14 });
    template.hasResourceProperties("AWS::Lambda::Function", { FunctionName: "svc-api-dev", MemorySize: 512, Timeout: 30 });
    assert.ok(JSON.stringify(template.findResources("AWS::Lambda::Function")).includes(":latest"));
    assert.throws(
      () =>
        synth((stack) =>
          createContainerFunction(stack, { serviceName: "x", code: { kind: "asset", directory: DOCKER_DIR }, ssmParameterPrefix: "x", lambdaServicePullPattern: "x*" }),
        ),
      /requires a repository/,
    );
  });
});
