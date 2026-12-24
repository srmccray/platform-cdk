"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.suppressNagRules = suppressNagRules;
const aws_cdk_lib_1 = require("aws-cdk-lib");
/**
 * Attach cdk-nag suppressions as `cdk_nag.rules_to_suppress` resource metadata
 * (the format `NagSuppressions.addResourceSuppressions` writes) without making
 * `cdk-nag` a runtime dependency of platform-cdk or its consumers. Metadata
 * changes never replace CloudFormation resources.
 */
function suppressNagRules(construct, suppressions, applyToChildren = true) {
    for (const s of suppressions) {
        if (s.reason.length < 10 || /[^\x20-\x7e]/.test(s.reason)) {
            throw new Error(`Suppression ${s.id} needs an ASCII reason of at least 10 characters`);
        }
    }
    const targets = applyToChildren ? construct.node.findAll() : [construct];
    for (const child of targets) {
        const l1 = child.node.defaultChild ?? child;
        if (!(l1 instanceof aws_cdk_lib_1.CfnResource))
            continue;
        const existing = (l1.getMetadata("cdk_nag")?.rules_to_suppress ?? []);
        const added = suppressions.map(({ id, reason, appliesTo }) => ({
            reason,
            id,
            ...(appliesTo ? { applies_to: appliesTo } : {}),
        }));
        const unique = [...new Set([...existing, ...added].map((r) => JSON.stringify(r)))];
        l1.addMetadata("cdk_nag", { rules_to_suppress: unique.map((r) => JSON.parse(r)) });
    }
}
