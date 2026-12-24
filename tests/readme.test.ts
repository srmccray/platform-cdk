import * as assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import type * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import * as ts from "typescript";
import { STANDARD_OUTPUT_KEYS } from "../src";
import { readmeExample } from "./support/readme";
import { nagErrorsOf } from "./support/synth";

const GENERATED = join(__dirname, ".generated");

/** Write the README example, importing this checkout's public frontdoor instead of the package. */
function writeExample(): string {
  mkdirSync(GENERATED, { recursive: true });
  const file = join(GENERATED, "readme-example.ts");
  const source = readmeExample().replace('from "@srmccray/platform-cdk"', 'from "../../src"');
  writeFileSync(file, `${source}\nexport { app };\n`);
  return file;
}

describe("README example", () => {
  it("type-checks under the repo's strict compiler options", () => {
    const file = writeExample();
    const config = ts.readConfigFile(join(__dirname, "..", "tsconfig.json"), ts.sys.readFile).config;
    const { options } = ts.parseJsonConfigFileContent(config, ts.sys, join(__dirname, ".."));
    const program = ts.createProgram([file], { ...options, noEmit: true });
    const diagnostics = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    assert.deepEqual(diagnostics, []);
  });

  it("synthesizes the documented stack with standard outputs and passes cdk-nag", () => {
    const { app } = require(writeExample()) as { app: cdk.App };
    const stack = app.node.findChild("ProjectThreeStack") as cdk.Stack;
    const template = Template.fromStack(stack);
    template.resourceCountIs("AWS::CloudWatch::Alarm", 4);
    template.resourceCountIs("AWS::Lambda::Alias", 1);
    const outputs = Object.keys(template.toJSON().Outputs);
    assert.deepEqual(outputs.sort(), [...STANDARD_OUTPUT_KEYS].sort());
    assert.deepEqual(nagErrorsOf(stack), []);
  });
});
