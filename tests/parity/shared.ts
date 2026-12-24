import * as assert from "node:assert/strict";
import { Template } from "aws-cdk-lib/assertions";
import type * as cdk from "aws-cdk-lib";
import { parityRows } from "../support/logical-id-map";
import { assertTemplateMatches, type ConsumerStack } from "../support/parity";
import { nagErrorsOf } from "../support/synth";

/** Full template parity, documented logical-ID/output-key presence, and cdk-nag cleanliness. */
export function assertConsumerParity(build: () => cdk.Stack, fixture: ConsumerStack, column: "identity" | "movie"): void {
  const stack = build();
  const template = Template.fromStack(stack);
  assertTemplateMatches(template, fixture);
  const json = template.toJSON() as { Resources: Record<string, unknown>; Outputs: Record<string, unknown> };
  const rows = parityRows();
  assert.ok(rows.length >= 10, "parity table not found in the logical-ID map");
  for (const row of rows) {
    const name = row[column];
    if (!name) continue;
    if (row.kind === "output") assert.ok(name in json.Outputs, `${fixture} lacks output ${name} (${row.label})`);
    else assert.ok(Object.keys(json.Resources).some((id) => id.includes(name)), `${fixture} lacks ${name}* (${row.label})`);
  }
  assert.deepEqual(nagErrorsOf(build()), [], `${fixture} has unsuppressed cdk-nag findings`);
}
