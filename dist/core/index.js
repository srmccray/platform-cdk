"use strict";
/**
 * Shared kernel used by every platform-cdk bounded context.
 *
 * These helpers were duplicated inline in `identity-service` and
 * `movie-ranking-v2`; their output must stay byte-identical to the originals so
 * resource names (and therefore live CloudFormation resources) never change.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_STAGE = void 0;
exports.resolveStage = resolveStage;
exports.cleanSsmPrefix = cleanSsmPrefix;
exports.resolveLogicalIds = resolveLogicalIds;
exports.DEFAULT_STAGE = "prod";
/**
 * Normalize a deployment stage exactly like both consumer stacks do:
 * `(stage || "prod").trim().toLowerCase() || "prod"`.
 */
function resolveStage(stage) {
    const normalized = (stage || exports.DEFAULT_STAGE).trim().toLowerCase() || exports.DEFAULT_STAGE;
    return {
        stage: normalized,
        nameSuffix: normalized === exports.DEFAULT_STAGE ? "" : `-${normalized}`,
    };
}
/**
 * Strip leading and trailing `/` from an SSM parameter prefix so it can be
 * embedded in `arn:aws:ssm:<region>:<account>:parameter/<prefix>/*`.
 */
function cleanSsmPrefix(prefix) {
    return prefix.replace(/^\/+|\/+$/g, "");
}
/**
 * Merge logical-ID overrides onto defaults, ignoring `undefined` and blank
 * values so callers can forward optional props verbatim.
 */
function resolveLogicalIds(defaults, overrides) {
    const resolved = { ...defaults };
    for (const key of Object.keys(overrides ?? {})) {
        const value = overrides?.[key]?.trim();
        if (value) {
            resolved[key] = value;
        }
    }
    return Object.freeze(resolved);
}
