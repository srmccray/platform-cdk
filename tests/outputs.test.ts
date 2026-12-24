import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import * as fc from "fast-check";
import {
  LEGACY_OUTPUT_KEYS,
  type LegacyAliasableKey,
  STANDARD_OUTPUT_KEYS,
  createApiRepository,
  createContainerFunction,
  createEdgeRouting,
  createSiteBucket,
  emitStandardOutputs,
} from "../src";
import { buildIdentityServiceStack, buildMovieRankingV2Stack } from "./support/consumers";
import { loadConsumerFixture, normalize } from "./support/parity";
import { TEST_ENV } from "./support/synth";

function outputsStack(opts: Omit<Parameters<typeof emitStandardOutputs>[1], "siteBucket" | "distribution" | "fn" | "repository" | "httpApi"> = {}) {
  const stack = new cdk.Stack(new cdk.App(), "Outputs", { env: TEST_ENV });
  const siteBucket = createSiteBucket(stack);
  const repository = createApiRepository(stack, { serviceName: "svc" });
  const { fn, liveAlias } = createContainerFunction(stack, { serviceName: "svc", code: { kind: "ecr", repository }, ssmParameterPrefix: "svc" });
  const edge = createEdgeRouting(stack, { serviceName: "svc", siteBucket, apiHandler: liveAlias });
  const emitted = emitStandardOutputs(stack, { siteBucket, distribution: edge.distribution, fn, repository, httpApi: edge.httpApi, ...opts });
  return { emitted, outputs: Template.fromStack(stack).toJSON().Outputs as Record<string, { Value: unknown }> };
}

describe("emitStandardOutputs", () => {
  it("Standard CfnOutputs satisfy the platform-ci deploy contract", () => {
    const { outputs } = outputsStack();
    assert.deepEqual(Object.keys(outputs).sort(), [...STANDARD_OUTPUT_KEYS].sort());
    assert.deepEqual(Object.keys(outputs).filter((k) => Object.values(LEGACY_OUTPUT_KEYS).includes(k as never)), []);
    const legacy = outputsStack({ legacyAliases: ["SiteBucketName", "DomainUrl", "HttpApiEndpoint"] }).outputs;
    for (const name of ["PortalBucketName", "CustomDomainUrl", "HttpApiUrl"]) assert.ok(name in legacy, name);
    assert.ok(Object.isFrozen(STANDARD_OUTPUT_KEYS));
  });

  it("DomainUrl falls back to the CloudFront URL without a custom domain", () => {
    const { outputs } = outputsStack();
    assert.deepEqual(outputs.DomainUrl.Value, outputs.CloudFrontUrl.Value);
    assert.equal(outputsStack({ domainName: "app.example.com" }).outputs.DomainUrl.Value, "https://app.example.com");
  });

  it("reproduces both consumers' output sets and values exactly", () => {
    for (const [build, fixture] of [
      [buildMovieRankingV2Stack, "MovieRankingV2Stack"],
      [buildIdentityServiceStack, "IdentityServiceStack"],
    ] as const) {
      const outputs = Template.fromStack(build()).toJSON().Outputs;
      assert.deepEqual(normalize(outputs), normalize(loadConsumerFixture(fixture).Outputs), fixture);
    }
  });

  it("each standard key appears once, as itself or its legacy alias, never both", () => {
    const aliasable = Object.keys(LEGACY_OUTPUT_KEYS) as LegacyAliasableKey[];
    fc.assert(
      fc.property(fc.subarray(aliasable), fc.subarray(["A", "B"]), (aliases, extraNames) => {
        const extra = Object.fromEntries(extraNames.map((n) => [`Extra${n}`, n]));
        const { outputs } = outputsStack({ legacyAliases: aliases, extra });
        assert.equal(Object.keys(outputs).length, STANDARD_OUTPUT_KEYS.length + extraNames.length);
        for (const key of aliasable) {
          const alias = LEGACY_OUTPUT_KEYS[key];
          assert.notEqual(key in outputs, alias in outputs, key);
        }
      }),
      { numRuns: 12 },
    );
  });

  it("rejects extra outputs that collide with standard keys", () => {
    assert.throws(() => outputsStack({ extra: { DistributionId: "x" } }), /collides/);
    assert.throws(() => outputsStack({ legacyAliases: ["DomainUrl"], extra: { CustomDomainUrl: "x" } }), /collides/);
  });
});
