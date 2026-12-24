/**
 * Public test-support helpers (ADR-0003): build a throwaway stack through the
 * same public factories a consumer would call, then inspect the synthesized
 * CloudFormation template. No private construct state is touched.
 */
import * as cdk from "aws-cdk-lib";
import { Annotations, Match, Template } from "aws-cdk-lib/assertions";
import { AwsSolutionsChecks } from "cdk-nag";

export const TEST_ENV = { account: "123456789012", region: "us-east-1" };

export interface Synthesized<T> {
  readonly stack: cdk.Stack;
  readonly template: Template;
  readonly result: T;
}

/** Create a stack with a deterministic env, apply `build`, and synthesize. */
export function synth<T>(
  build: (stack: cdk.Stack) => T,
  stackId = "TestStack",
): Synthesized<T> {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, stackId, { env: TEST_ENV });
  const result = build(stack);
  return { stack, template: Template.fromStack(stack), result };
}

export interface NagFinding {
  readonly path: string;
  readonly message: string;
}

/**
 * Synthesize `build` with cdk-nag `AwsSolutionsChecks` applied and return every
 * unsuppressed AwsSolutions error. Callers assert the list is empty.
 */
export function synthWithNag<T>(
  build: (stack: cdk.Stack) => T,
  stackId = "NagStack",
): Synthesized<T> & { readonly nagErrors: NagFinding[] } {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, stackId, { env: TEST_ENV });
  const result = build(stack);
  cdk.Aspects.of(stack).add(new AwsSolutionsChecks({ verbose: true }));
  const template = Template.fromStack(stack);
  const nagErrors = Annotations.fromStack(stack)
    .findError("*", Match.stringLikeRegexp("AwsSolutions-.*"))
    .map((m) => ({ path: m.id, message: String(m.entry.data) }));
  return { stack, template, result, nagErrors };
}

/** Logical IDs of every resource of `type` in the template. */
export function logicalIdsOfType(template: Template, type: string): string[] {
  return Object.keys(template.findResources(type)).sort();
}

/** Apply AwsSolutionsChecks to an existing stack and return unsuppressed errors. */
export function nagErrorsOf(stack: cdk.Stack): NagFinding[] {
  cdk.Aspects.of(stack).add(new AwsSolutionsChecks({ verbose: true }));
  Template.fromStack(stack);
  return Annotations.fromStack(stack)
    .findError("*", Match.stringLikeRegexp("AwsSolutions-.*"))
    .map((m) => ({ path: m.id, message: String(m.entry.data) }));
}
