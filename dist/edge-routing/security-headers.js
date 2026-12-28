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
exports.CSP_REPORT_ONLY_HEADER = exports.DEFAULT_PERMISSIONS_POLICY = exports.RESPONSE_HEADER_MAX_CHARS = void 0;
exports.createSecurityHeadersPolicy = createSecurityHeadersPolicy;
const cdk = __importStar(require("aws-cdk-lib"));
const cloudfront = __importStar(require("aws-cdk-lib/aws-cloudfront"));
/** CloudFront's limit on a single response header value, CSP included. */
exports.RESPONSE_HEADER_MAX_CHARS = 1783;
exports.DEFAULT_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
exports.CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";
function checkHeader(name, value) {
    const trimmed = value.trim();
    if (trimmed.length === 0)
        throw new Error(`securityHeaders: ${name} must not be empty`);
    if (trimmed.length > exports.RESPONSE_HEADER_MAX_CHARS) {
        throw new Error(`securityHeaders: ${name} is ${trimmed.length} characters; CloudFront allows ${exports.RESPONSE_HEADER_MAX_CHARS}`);
    }
    return trimmed;
}
/**
 * One response headers policy for every behaviour (TASK-0025): the consumer's CSP (enforced
 * or report-only), HSTS for a year with subdomains, nosniff, a strict referrer policy,
 * frame denial and a Permissions-Policy. Every header overrides the origin's value.
 */
function createSecurityHeadersPolicy(scope, props) {
    const csp = checkHeader("contentSecurityPolicy", props.contentSecurityPolicy);
    const permissions = checkHeader("permissionsPolicy", props.permissionsPolicy ?? exports.DEFAULT_PERMISSIONS_POLICY);
    const customHeaders = [
        { header: "Permissions-Policy", value: permissions, override: true },
    ];
    if (props.reportOnly)
        customHeaders.push({ header: exports.CSP_REPORT_ONLY_HEADER, value: csp, override: true });
    return new cloudfront.ResponseHeadersPolicy(scope, props.policyId ?? "SecurityHeadersPolicy", {
        comment: props.reportOnly ? "Security headers (CSP report-only)" : "Security headers",
        securityHeadersBehavior: {
            ...(props.reportOnly ? {} : { contentSecurityPolicy: { contentSecurityPolicy: csp, override: true } }),
            strictTransportSecurity: {
                accessControlMaxAge: cdk.Duration.seconds(31_536_000),
                includeSubdomains: true,
                override: true,
            },
            contentTypeOptions: { override: true },
            referrerPolicy: {
                referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
                override: true,
            },
            frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        },
        customHeadersBehavior: { customHeaders },
    });
}
