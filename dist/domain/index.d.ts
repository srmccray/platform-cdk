import * as acm from "aws-cdk-lib/aws-certificatemanager";
import type * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as route53 from "aws-cdk-lib/aws-route53";
import type { Construct } from "constructs";
export interface CustomDomainInput {
    /** Omit to serve only from the CloudFront default domain (no ACM/Route53 resources). */
    readonly domainName?: string;
    readonly hostedZoneName?: string;
    /** Import the zone by ID (no lookup). Required with `hostedZoneName` for alias records. */
    readonly hostedZoneId?: string;
    /** Import an existing us-east-1 certificate instead of creating a DNS-validated one. */
    readonly certificateArn?: string;
    /**
     * Opt in to `HostedZone.fromLookup` when `hostedZoneId` is absent (requires a
     * concrete stack env and AWS credentials at synth time). Default `false`.
     */
    readonly lookupHostedZone?: boolean;
}
export interface CustomDomainConfig {
    readonly certificate?: acm.ICertificate;
    /** Pass to `Distribution.domainNames`; set only when a certificate exists. */
    readonly domainNames?: string[];
    readonly hostedZone?: route53.IHostedZone;
}
export declare const HOSTED_ZONE_ID = "HostedZone";
export declare const DOMAIN_CERTIFICATE_ID = "DomainCertificate";
export declare const ALIAS_A_RECORD_ID = "AliasARecord";
export declare const ALIAS_AAAA_RECORD_ID = "AliasAaaaRecord";
/**
 * Resolve an optional custom domain for a CloudFront distribution. Returns `{}`
 * when `domainName` is omitted. Imports `certificateArn` when given, otherwise
 * creates a DNS-validated certificate when a hosted zone is available.
 */
export declare function resolveCustomDomain(scope: Construct, input: CustomDomainInput): CustomDomainConfig;
/** Record name relative to the zone (`auth.example.com` in `example.com` gives `auth`). */
export declare function relativeRecordName(domainName: string, zoneName: string): string;
/** Create Route53 A and AAAA alias records to `distribution` when both a domain and zone exist. */
export declare function attachAliasRecords(scope: Construct, distribution: cloudfront.IDistribution, domainName?: string, hostedZone?: route53.IHostedZone): void;
