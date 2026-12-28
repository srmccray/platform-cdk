import * as cdk from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";

/** CloudFront's limit on a single response header value, CSP included. */
export const RESPONSE_HEADER_MAX_CHARS = 1783;
export const DEFAULT_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
export const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";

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

function checkHeader(name: string, value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error(`securityHeaders: ${name} must not be empty`);
  if (trimmed.length > RESPONSE_HEADER_MAX_CHARS) {
    throw new Error(
      `securityHeaders: ${name} is ${trimmed.length} characters; CloudFront allows ${RESPONSE_HEADER_MAX_CHARS}`,
    );
  }
  return trimmed;
}

/**
 * One response headers policy for every behaviour (TASK-0025): the consumer's CSP (enforced
 * or report-only), HSTS for a year with subdomains, nosniff, a strict referrer policy,
 * frame denial and a Permissions-Policy. Every header overrides the origin's value.
 */
export function createSecurityHeadersPolicy(
  scope: cdk.Stack,
  props: SecurityHeadersProps,
): cloudfront.ResponseHeadersPolicy {
  const csp = checkHeader("contentSecurityPolicy", props.contentSecurityPolicy);
  const permissions = checkHeader(
    "permissionsPolicy",
    props.permissionsPolicy ?? DEFAULT_PERMISSIONS_POLICY,
  );
  const customHeaders: cloudfront.ResponseCustomHeader[] = [
    { header: "Permissions-Policy", value: permissions, override: true },
  ];
  if (props.reportOnly) customHeaders.push({ header: CSP_REPORT_ONLY_HEADER, value: csp, override: true });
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
