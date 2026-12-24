"use strict";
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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildCachedBehaviors = buildCachedBehaviors;
const cloudfront = __importStar(require("aws-cdk-lib/aws-cloudfront"));
/** Create one cache policy per spec and the matching behaviors toward `origin`. */
function buildCachedBehaviors(scope, origin, specs = {}) {
    const behaviors = {};
    for (const [pattern, spec] of Object.entries(specs)) {
        const [min, def, max] = [spec.minTtl, spec.defaultTtl, spec.maxTtl].map((d) => d.toSeconds());
        if (!(min <= def && def <= max)) {
            throw new Error(`${pattern}: TTLs must satisfy minTtl <= defaultTtl <= maxTtl`);
        }
        const cachePolicy = new cloudfront.CachePolicy(scope, spec.cachePolicyId, {
            minTtl: spec.minTtl,
            defaultTtl: spec.defaultTtl,
            maxTtl: spec.maxTtl,
            enableAcceptEncodingGzip: spec.enableAcceptEncodingGzip ?? true,
            enableAcceptEncodingBrotli: spec.enableAcceptEncodingBrotli ?? true,
        });
        behaviors[pattern] = {
            origin,
            viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            allowedMethods: spec.allowedMethods ?? cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
            cachePolicy,
        };
    }
    return behaviors;
}
