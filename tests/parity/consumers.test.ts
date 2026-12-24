import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import { buildIdentityServiceStack, buildMovieRankingV2Stack } from "../support/consumers";
import { parityRows } from "../support/logical-id-map";
import { canonicalLogicalId, canonicalizeTemplate, type NormalizableTemplate } from "../support/normalize";
import { loadConsumerFixture } from "../support/parity";
import { assertConsumerParity } from "./shared";

const hex = (n: number, upper = false) =>
  fc.stringMatching(new RegExp(`^[0-9${upper ? "A-F" : "a-f"}]{${n}}$`));

const logicalId = fc.oneof(
  fc.stringMatching(/^[A-Z][A-Za-z0-9]{2,20}$/),
  fc.tuple(fc.stringMatching(/^[A-Z][A-Za-z]{2,10}$/), hex(8, true), hex(32)).map(([p, a, b]) => `${p}CurrentVersion${a}${b}`),
);

const templateArb = fc.uniqueArray(logicalId, { minLength: 1, maxLength: 8 }).chain((ids) =>
  fc.record({
    Resources: fc.constant(
      Object.fromEntries(
        ids.map((id, i) => [
          id,
          { Type: "AWS::Test::Thing", Properties: { Ref: { Ref: ids[(i + 1) % ids.length] }, Image: "a".repeat(64) }, Metadata: { p: id } },
        ]),
      ),
    ),
    Outputs: fc.constant({ Out: { Value: { Ref: ids[0] } } }),
  }),
);

describe("consumer-equivalent parity", () => {
  it("Consumer-equivalent stacks preserve every critical logical ID and output key", () => {
    assertConsumerParity(buildMovieRankingV2Stack, "MovieRankingV2Stack", "movie");
    assertConsumerParity(buildIdentityServiceStack, "IdentityServiceStack", "identity");
  });

  it("the parity table names IDs present in the golden fixtures themselves", () => {
    for (const [fixture, column] of [["IdentityServiceStack", "identity"], ["MovieRankingV2Stack", "movie"]] as const) {
      const { Resources, Outputs } = loadConsumerFixture(fixture);
      for (const row of parityRows()) {
        const name = row[column];
        if (!name) continue;
        const pool = row.kind === "output" ? Object.keys(Outputs) : Object.keys(Resources);
        assert.ok(pool.some((id) => (row.kind === "output" ? id === name : id.includes(name))), `${fixture}: ${name}`);
      }
    }
  });

  it("template normalization is idempotent and never drops a logical ID", () => {
    fc.assert(
      fc.property(templateArb, (template: NormalizableTemplate) => {
        const once = canonicalizeTemplate(template);
        assert.deepEqual(canonicalizeTemplate(once), once);
        assert.deepEqual(Object.keys(once.Resources).sort(), Object.keys(template.Resources).map(canonicalLogicalId).sort());
        assert.equal(Object.keys(once.Resources).length, Object.keys(template.Resources).length);
        assert.ok(!JSON.stringify(once).includes("a".repeat(64)));
        assert.ok(!JSON.stringify(once).includes('"Metadata"'));
      }),
    );
  });

  it("canonicalLogicalId only rewrites content-hashed Lambda version IDs", () => {
    assert.equal(
      canonicalLogicalId("ApiFunctionCurrentVersion0ECFE39546e2eaabd658a57a2449bcfaf36fab4c"),  // spec-ops: ignore-secret (CloudFormation logical ID)
      "ApiFunctionCurrentVersion0ECFE395<content-hash>",
    );
    for (const id of ["ApiFunctionCE271BD4", "LiveAlias9B8FFEA9", "LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8aFD4BFC8A"]) {  // spec-ops: ignore-secret (CloudFormation logical ID)
      assert.equal(canonicalLogicalId(id), id);
    }
  });
});
