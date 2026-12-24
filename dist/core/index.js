"use strict";
/**
 * Shared kernel used by every platform-cdk bounded context.
 *
 * These helpers were duplicated inline in `identity-service` and
 * `movie-ranking-v2`; their output must stay byte-identical to the originals so
 * resource names (and therefore live CloudFormation resources) never change.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_STAGE = void 0;
exports.resolveStage = resolveStage;
exports.cleanSsmPrefix = cleanSsmPrefix;
exports.resolveLogicalIds = resolveLogicalIds;
__exportStar(require("./nag"), exports);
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
