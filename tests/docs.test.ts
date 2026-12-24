import * as assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as ts from "typescript";
import {
  REPO_ROOT,
  brokenRelativeLinks,
  codeSpanIdentifiers,
  compiledExamples,
  consumerMarkdownFiles,
  exportedSymbols,
} from "./support/docs";
import { nagErrorsOf } from "./support/synth";

const GENERATED = join(__dirname, ".generated");

/** Write an example that imports this checkout's frontdoor instead of the published package. */
function writeExample(name: string, source: string): string {
  mkdirSync(GENERATED, { recursive: true });
  const file = join(GENERATED, `docs-${name}.ts`);
  writeFileSync(file, `${source.replace(/from "@srmccray\/platform-cdk"/g, 'from "../../src"')}\nexport { app };\n`);
  return file;
}

function typeErrors(file: string): string[] {
  const config = ts.readConfigFile(join(REPO_ROOT, "tsconfig.json"), ts.sys.readFile).config;
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, REPO_ROOT);
  const program = ts.createProgram([file], { ...options, noEmit: true });
  return ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

describe("Consumer documentation drift gates (US-0007)", () => {
  it("Every public export is documented in the construct reference", () => {
    const documented = codeSpanIdentifiers(readFileSync(join(REPO_ROOT, "docs", "reference", "constructs.md"), "utf8"));
    const exports = exportedSymbols();
    assert.ok(exports.length > 50, `expected the full export surface, got ${exports.length}`);
    assert.deepEqual(exports.filter((name) => !documented.has(name)), []);
  });

  it("Every relative link in the consumer docs resolves", () => {
    const files = consumerMarkdownFiles();
    assert.ok(files.length >= 10, `expected README plus the Diataxis pages, got ${files.length}`);
    assert.deepEqual(files.flatMap(brokenRelativeLinks), []);
  });

  it("Compiled docs examples type-check and synthesize cleanly", () => {
    const examples = compiledExamples();
    const names = examples.map((e) => e.name).sort();
    assert.deepEqual(names, ["agent-stack-template", "tutorial-first-stack"]);
    for (const example of examples) {
      const file = writeExample(example.name, example.source);
      assert.deepEqual(typeErrors(file), [], `${example.file} (${example.name}) does not type-check`);
      const { app } = require(file) as { app: cdk.App };
      const stacks = app.node.children.filter((c): c is cdk.Stack => cdk.Stack.isStack(c));
      assert.ok(stacks.length > 0, `${example.file} (${example.name}) defines no stack`);
      for (const stack of stacks) assert.deepEqual(nagErrorsOf(stack), [], `${example.name}: ${stack.stackName}`);
    }
  });
});
