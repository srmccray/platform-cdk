import { CfnResource } from "aws-cdk-lib";
import type { IConstruct } from "constructs";

/** A cdk-nag rule suppression with a mandatory written justification. */
export interface NagSuppression {
  /** Rule ID, e.g. `AwsSolutions-IAM5`. */
  readonly id: string;
  /** Why the finding is intentional (ASCII, >= 10 chars, as cdk-nag requires). */
  readonly reason: string;
  /**
   * Restrict to specific findings, e.g. `Resource::*`, or `{ regex: "/^Resource::arn:aws:ssm:.*$/" }`
   * for findings whose text contains unresolved tokens.
   */
  readonly appliesTo?: (string | { readonly regex: string })[];
}

/**
 * Attach cdk-nag suppressions as `cdk_nag.rules_to_suppress` resource metadata
 * (the format `NagSuppressions.addResourceSuppressions` writes) without making
 * `cdk-nag` a runtime dependency of platform-cdk or its consumers. Metadata
 * changes never replace CloudFormation resources.
 */
export function suppressNagRules(
  construct: IConstruct,
  suppressions: NagSuppression[],
  applyToChildren = true,
): void {
  for (const s of suppressions) {
    if (s.reason.length < 10 || /[^\x20-\x7e]/.test(s.reason)) {
      throw new Error(`Suppression ${s.id} needs an ASCII reason of at least 10 characters`);
    }
  }
  const targets = applyToChildren ? construct.node.findAll() : [construct];
  for (const child of targets) {
    const l1 = child.node.defaultChild ?? child;
    if (!(l1 instanceof CfnResource)) continue;
    const existing = (l1.getMetadata("cdk_nag")?.rules_to_suppress ?? []) as unknown[];
    const added = suppressions.map(({ id, reason, appliesTo }) => ({
      reason,
      id,
      ...(appliesTo ? { applies_to: appliesTo } : {}),
    }));
    const unique = [...new Set([...existing, ...added].map((r) => JSON.stringify(r)))];
    l1.addMetadata("cdk_nag", { rules_to_suppress: unique.map((r) => JSON.parse(r)) });
  }
}
