/**
 * Golden-fixture parity helpers (PRD-0005). Fixtures are the live consumers'
 * synthesized templates (see scripts/regen-consumer-fixtures.mjs); comparisons
 * normalize content-addressed asset hashes and ignore CDK path metadata.
 */
import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Template } from "aws-cdk-lib/assertions";

export type ConsumerStack =
  | "IdentityServiceStack"
  | "MovieRankingV2Stack"
  | "MovieRankingOidcRoleStack";

export interface TemplateJson {
  Resources: Record<string, Record<string, unknown>>;
  Outputs: Record<string, unknown>;
}

const FIXTURE_DIR = join(__dirname, "..", "fixtures", "consumers");
const HASH = /[0-9a-f]{64}/g;

export function loadConsumerFixture(stack: ConsumerStack): TemplateJson {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, `${stack}.template.json`), "utf8"));
}

/** Deep-normalize asset hashes so content-addressed values compare equal. */
export function normalize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replace(HASH, "<asset-hash>"));
}

function withoutMetadata(resource: Record<string, unknown> | undefined) {
  if (!resource) return resource;
  const { Metadata: _metadata, ...rest } = resource;
  return rest;
}

/**
 * Assert that each listed logical ID exists in both templates with identical
 * (normalized) type, properties, and dependencies.
 */
export function assertResourcesMatch(
  template: Template,
  fixture: ConsumerStack,
  logicalIds: string[],
): void {
  const actual = template.toJSON() as TemplateJson;
  const expected = loadConsumerFixture(fixture);
  assert.ok(logicalIds.length > 0, "no logical IDs to compare");
  for (const id of logicalIds) {
    assert.ok(expected.Resources[id], `fixture ${fixture} lacks ${id}`);
    assert.ok(actual.Resources[id], `synthesized template lacks ${id} (from ${fixture})`);
    try {
      assert.deepEqual(
        normalize(withoutMetadata(actual.Resources[id])),
        normalize(withoutMetadata(expected.Resources[id])),
      );
    } catch (err) {
      (err as Error).message = `${id} differs from ${fixture}:\n${(err as Error).message}`;
      throw err;
    }
  }
}

/** Logical IDs in a fixture whose resource type matches one of `types`. */
export function fixtureIdsOfType(fixture: ConsumerStack, ...types: string[]): string[] {
  const { Resources } = loadConsumerFixture(fixture);
  return Object.keys(Resources)
    .filter((id) => types.includes(String(Resources[id].Type)))
    .sort();
}

/** Assert every resource and output of `fixture` is reproduced exactly (nothing missing, nothing extra). */
export function assertTemplateMatches(template: Template, fixture: ConsumerStack): void {
  const actual = template.toJSON() as TemplateJson;
  const expected = loadConsumerFixture(fixture);
  const actualIds = Object.keys(actual.Resources).filter((id) => actual.Resources[id].Type !== "AWS::CDK::Metadata");
  assert.deepEqual(actualIds.sort(), Object.keys(expected.Resources).sort(), `${fixture} resource set differs`);
  assertResourcesMatch(template, fixture, actualIds);
  assert.deepEqual(normalize(actual.Outputs ?? {}), normalize(expected.Outputs), `${fixture} outputs differ`);
}
