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
exports.LEGACY_OUTPUT_KEYS = exports.STANDARD_OUTPUT_KEYS = void 0;
exports.emitStandardOutputs = emitStandardOutputs;
const cdk = __importStar(require("aws-cdk-lib"));
/**
 * Output keys consumed by platform-ci `reusable-deploy-serverless.yml`
 * (ADR-0015). Renaming one is not a resource replacement, but it breaks every
 * workflow that reads it.
 */
exports.STANDARD_OUTPUT_KEYS = Object.freeze([
    "SiteBucketName",
    "DistributionId",
    "LambdaFunctionName",
    "EcrRepositoryUri",
    "DomainUrl",
    "CloudFrontUrl",
    "HttpApiEndpoint",
]);
/** Legacy key names still read by identity-service's workflows. */
exports.LEGACY_OUTPUT_KEYS = Object.freeze({
    SiteBucketName: "PortalBucketName",
    DomainUrl: "CustomDomainUrl",
    HttpApiEndpoint: "HttpApiUrl",
});
/** Emit the platform-ci output contract on `scope` and return key → value. */
function emitStandardOutputs(scope, props) {
    const cloudFrontUrl = `https://${props.distribution.distributionDomainName}`;
    const values = {
        SiteBucketName: props.siteBucket.bucketName,
        DistributionId: props.distribution.distributionId,
        LambdaFunctionName: props.fn.functionName,
        EcrRepositoryUri: props.repository.repositoryUri,
        DomainUrl: props.domainName ? `https://${props.domainName}` : cloudFrontUrl,
        CloudFrontUrl: cloudFrontUrl,
        HttpApiEndpoint: props.httpApi.apiEndpoint,
    };
    const legacy = new Set(props.legacyAliases ?? []);
    const omit = new Set(props.omit ?? []);
    const emitted = {};
    for (const key of exports.STANDARD_OUTPUT_KEYS) {
        if (omit.has(key))
            continue;
        const name = legacy.has(key) ? exports.LEGACY_OUTPUT_KEYS[key] : key;
        emitted[name] = values[key];
    }
    for (const [name, value] of Object.entries(props.extra ?? {})) {
        if (name in emitted || exports.STANDARD_OUTPUT_KEYS.includes(name)) {
            throw new Error(`extra output ${name} collides with a standard output key`);
        }
        emitted[name] = value;
    }
    for (const [name, value] of Object.entries(emitted)) {
        new cdk.CfnOutput(scope, name, { value });
    }
    return emitted;
}
