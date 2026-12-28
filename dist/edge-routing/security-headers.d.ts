import * as cdk from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
/** CloudFront's limit on a single response header value, CSP included. */
export declare const RESPONSE_HEADER_MAX_CHARS = 1783;
export declare const DEFAULT_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
export declare const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";
export interface SecurityHeadersProps {
    /** The consumer's Content-Security-Policy; there is no default (only the consumer knows its origins). */
    readonly contentSecurityPolicy: string;
    /** Send the policy as `Content-Security-Policy-Report-Only` instead of enforcing it. */
    readonly reportOnly?: boolean;
    /** Defaults to `camera=(), microphone=(), geolocation=()`. */
    readonly permissionsPolicy?: string;
    /** Logical ID of the policy (default `SecurityHeadersPolicy`). */
    readonly policyId?: string;
}
/**
 * One response headers policy for every behaviour (TASK-0025): the consumer's CSP (enforced
 * or report-only), HSTS for a year with subdomains, nosniff, a strict referrer policy,
 * frame denial and a Permissions-Policy. Every header overrides the origin's value.
 */
export declare function createSecurityHeadersPolicy(scope: cdk.Stack, props: SecurityHeadersProps): cloudfront.ResponseHeadersPolicy;
