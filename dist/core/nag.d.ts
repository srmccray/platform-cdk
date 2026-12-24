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
    readonly appliesTo?: (string | {
        readonly regex: string;
    })[];
}
/**
 * Attach cdk-nag suppressions as `cdk_nag.rules_to_suppress` resource metadata
 * (the format `NagSuppressions.addResourceSuppressions` writes) without making
 * `cdk-nag` a runtime dependency of platform-cdk or its consumers. Metadata
 * changes never replace CloudFormation resources.
 */
export declare function suppressNagRules(construct: IConstruct, suppressions: NagSuppression[], applyToChildren?: boolean): void;
