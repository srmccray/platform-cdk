import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import {
  PLATFORM_CDK_VERSION,
  cleanSsmPrefix,
  resolveLogicalIds,
  resolveStage,
} from "../src";
import { synth, synthWithNag } from "./support/synth";

describe("core shared kernel", () => {
  it("Test harness and shared kernel initialize cleanly", () => {
    assert.equal(PLATFORM_CDK_VERSION, "0.2.0");
    assert.deepEqual(resolveStage("dev"), { stage: "dev", nameSuffix: "-dev" });
    const { template } = synth((s) => new cdk.CfnWaitConditionHandle(s, "Probe"));
    assert.ok(template.toJSON());
  });

  it("resolveStage matches both consumer stacks' inline normalization", () => {
    // Inline expression copied from identity-service and movie-ranking-v2.
    const legacy = (s?: string) => {
      const stage = (s || "prod").trim().toLowerCase() || "prod";
      return { stage, nameSuffix: stage === "prod" ? "" : `-${stage}` };
    };
    for (const input of ["prod", "dev", " Staging ", "", "   ", undefined]) {
      assert.deepEqual(resolveStage(input), legacy(input), String(input));
    }
  });

  it("resolveStage is idempotent and suffix is empty iff stage is prod", () => {
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: undefined }), (input) => {
        const once = resolveStage(input);
        assert.deepEqual(resolveStage(once.stage), once);
        assert.equal(once.nameSuffix === "", once.stage === "prod");
        assert.equal(once.stage, once.stage.trim().toLowerCase());
        assert.notEqual(once.stage, "");
      }),
    );
  });

  it("cleanSsmPrefix strips slashes and is idempotent", () => {
    assert.equal(cleanSsmPrefix("/movie-ranking-v2/prod/"), "movie-ranking-v2/prod");
    assert.equal(cleanSsmPrefix("identity-service/prod"), "identity-service/prod");
    fc.assert(
      fc.property(fc.string(), (input) => {
        const clean = cleanSsmPrefix(input);
        assert.ok(!clean.startsWith("/") && !clean.endsWith("/"));
        assert.equal(cleanSsmPrefix(clean), clean);
      }),
    );
  });

  it("resolveLogicalIds overrides only provided non-blank keys", () => {
    const defaults = { a: "DefaultA", b: "DefaultB", c: "DefaultC" } as const;
    fc.assert(
      fc.property(
        fc.record(
          {
            a: fc.option(fc.string(), { nil: undefined }),
            b: fc.option(fc.string(), { nil: undefined }),
            c: fc.option(fc.string(), { nil: undefined }),
          },
          { requiredKeys: [] },
        ),
        (overrides) => {
          const ids = resolveLogicalIds(defaults, overrides);
          for (const key of ["a", "b", "c"] as const) {
            const o = overrides[key]?.trim();
            assert.equal(ids[key], o ? o : defaults[key]);
          }
          assert.ok(Object.isFrozen(ids));
        },
      ),
    );
  });

  it("synthWithNag surfaces unsuppressed AwsSolutions errors", () => {
    const { nagErrors } = synthWithNag(
      (stack) => new cdk.aws_s3.Bucket(stack, "Unhardened"),
    );
    assert.ok(nagErrors.some((f) => f.message.includes("AwsSolutions-S10")));
  });
});
