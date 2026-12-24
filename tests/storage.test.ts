import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import {
  DEFAULT_DOCKER_ASSET_EXCLUDES,
  createApiRepository,
  createEdgeRouting,
  createSiteBucket,
  dockerAssetExcludes,
} from "../src";
import { assertResourcesMatch } from "./support/parity";
import { liveAlias } from "./support/stacks";
import { nagErrorsOf, synth } from "./support/synth";

/** identity-service/infra/lib/identity-service-stack.ts DOCKER_ASSET_EXCLUDES, verbatim. */
const IDENTITY_EXCLUDES = [
  "portal", "portal/**", "infra", "infra/**", "infra/.cdk.out", "infra/.cdk.out/**", "infra/node_modules",
  "infra/node_modules/**", "tests", "tests/**", "docs", "docs/**", "site", "site/**", "dist", "dist/**",
  "examples", "examples/**", "config", "config/**", "node_modules", "node_modules/**", ".venv", ".venv/**",
  ".worktrees", ".worktrees/**", ".git", ".git/**", ".specops", ".specops/**", ".spec-ops", ".spec-ops/**",
  ".pytest_cache", ".pytest_cache/**", ".hypothesis", ".hypothesis/**", ".mutmut-cache", ".mutmut-cache/**",
  ".cdk.out", ".cdk.out/**", ".neon", "*.md", ".env*", "**/__pycache__", "**/__pycache__/**",
];

const AUTO_DELETE = [
  "CustomS3AutoDeleteObjectsCustomResourceProviderRole3B1BD092",  // spec-ops: ignore-secret (CloudFormation logical ID)
  "CustomS3AutoDeleteObjectsCustomResourceProviderHandler9D90184F",  // spec-ops: ignore-secret (CloudFormation logical ID)
];

describe("storage primitives", () => {
  it("Site bucket and ECR repository enforce secure defaults", () => {
    const { template } = synth((stack) => {
      createSiteBucket(stack);
      createApiRepository(stack, { serviceName: "project-three" });
    });
    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
      BucketEncryption: { ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } }] },
    });
    const policy = JSON.stringify(template.findResources("AWS::S3::BucketPolicy"));
    assert.ok(policy.includes('"aws:SecureTransport":"false"') && policy.includes('"Effect":"Deny"'));
    const repo = Object.values(template.findResources("AWS::ECR::Repository"))[0];
    assert.equal(repo.DeletionPolicy, "Retain");
    assert.deepEqual(repo.Properties.ImageScanningConfiguration, { ScanOnPush: true });
    assert.equal(JSON.parse(repo.Properties.LifecyclePolicy.LifecyclePolicyText).rules[0].selection.countNumber, 10);
    const pull = repo.Properties.RepositoryPolicyText.Statement[0];
    assert.deepEqual(pull.Principal, { Service: "lambda.amazonaws.com" });
    assert.equal(pull.Condition.StringLike["aws:sourceArn"], "arn:aws:lambda:us-east-1:123456789012:function:project-three-api*");
  });

  it("reproduces movie-ranking-v2 storage resources exactly", () => {
    const { template } = synth((stack) => {
      const bucket = createSiteBucket(stack);
      createApiRepository(stack, { serviceName: "movie-ranking-v2" }); // pull statement only; fromEcr adds the rest (TASK-0008)
      createEdgeRouting(stack, { serviceName: "movie-ranking-v2", siteBucket: bucket, apiHandler: liveAlias(stack) });
    }, "MovieRankingV2Stack");
    assertResourcesMatch(template, "MovieRankingV2Stack", [
      "SiteBucket397A1860",
      "SiteBucketPolicy3AC1D0F8",
      "SiteBucketAutoDeleteObjectsCustomResource9585E968",  // spec-ops: ignore-secret (CloudFormation logical ID)
      ...AUTO_DELETE,
    ]);
  });

  it("reproduces identity-service storage resources exactly with enforceSSL false", () => {
    const { template } = synth((stack) => {
      const bucket = createSiteBucket(stack, { id: "PortalBucket", enforceSSL: false });
      createApiRepository(stack, { serviceName: "identity-service", lambdaFunctionNamePattern: "*" });
      createEdgeRouting(stack, {
        serviceName: "identity-service",
        siteBucket: bucket,
        apiHandler: liveAlias(stack),
        ids: { distributionId: "Distribution", integrationId: "LambdaIntegration", explicitOacId: "PortalOAC" },
      });
    }, "IdentityServiceStack");
    assertResourcesMatch(template, "IdentityServiceStack", [
      "PortalBucketF34416C0",
      "PortalBucketPolicyAF0FA7F5",
      "PortalBucketAutoDeleteObjectsCustomResourceBC251FA1",  // spec-ops: ignore-secret (CloudFormation logical ID)
      "ApiRepositoryB8378B43",
      ...AUTO_DELETE,
    ]);
  });

  it("dockerAssetExcludes reproduces identity-service's list and never drops defaults", () => {
    assert.deepEqual(dockerAssetExcludes("portal", "portal/**"), IDENTITY_EXCLUDES);
    for (const must of [".git/**", ".env*", ".venv/**", "node_modules/**", "infra/**", "**/__pycache__/**"]) {
      assert.ok(DEFAULT_DOCKER_ASSET_EXCLUDES.includes(must), must);
    }
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z.*/]{1,12}$/), { maxLength: 6 }), (extra) => {
        const out = dockerAssetExcludes(...extra);
        for (const d of DEFAULT_DOCKER_ASSET_EXCLUDES) assert.ok(out.includes(d));
        for (const e of extra) assert.ok(out.includes(e));
        assert.equal(new Set(out).size, out.length);
      }),
    );
    assert.ok(Object.isFrozen(DEFAULT_DOCKER_ASSET_EXCLUDES));
  });

  it("stage suffixes repository names and RETAIN buckets never auto-delete", () => {
    const { template } = synth((stack) => {
      createApiRepository(stack, { serviceName: "svc", stage: "Dev" });
      createSiteBucket(stack, { removalPolicy: cdk.RemovalPolicy.RETAIN });
    });
    template.hasResourceProperties("AWS::ECR::Repository", { RepositoryName: "svc-api-dev" });
    template.resourceCountIs("Custom::S3AutoDeleteObjects", 0);
    assert.throws(() => synth((s) => createApiRepository(s, { serviceName: "x", maxImageCount: 0 })), /positive integer/);
  });

  it("cdk-nag reports nothing unsuppressed for the default storage primitives", () => {
    const stack = new cdk.Stack(new cdk.App(), "NagStorage", { env: { account: "123456789012", region: "us-east-1" } });
    createSiteBucket(stack);
    createApiRepository(stack, { serviceName: "svc" });
    assert.deepEqual(nagErrorsOf(stack), []);
  });

  it("control: an unsuppressed bucket raises AwsSolutions-S1", () => {
    const stack = new cdk.Stack(new cdk.App(), "NagControl");
    new cdk.aws_s3.Bucket(stack, "Raw", { enforceSSL: true });
    assert.ok(nagErrorsOf(stack).some((f) => f.message.includes("AwsSolutions-S1")));
  });
});
