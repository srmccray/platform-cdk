import * as assert from "node:assert/strict";
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { PLATFORM_CDK_VERSION } from "../src";

assert.equal(PLATFORM_CDK_VERSION, "0.1.0");

const app = new cdk.App();
const stack = new cdk.Stack(app, "SmokeStack");
const template = Template.fromStack(stack);
assert.ok(template.toJSON());
console.log("OK: @srmccray/platform-cdk smoke test passed.");
