// Optional custom domain: ACM certificate and Route53 CloudFront alias records (PRD-0002).
import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import type * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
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

export const HOSTED_ZONE_ID = "HostedZone";
export const DOMAIN_CERTIFICATE_ID = "DomainCertificate";
export const ALIAS_A_RECORD_ID = "AliasARecord";
export const ALIAS_AAAA_RECORD_ID = "AliasAaaaRecord";

function resolveHostedZone(scope: Construct, input: CustomDomainInput): route53.IHostedZone | undefined {
  if (input.hostedZoneId && input.hostedZoneName) {
    return route53.HostedZone.fromHostedZoneAttributes(scope, HOSTED_ZONE_ID, {
      hostedZoneId: input.hostedZoneId,
      zoneName: input.hostedZoneName,
    });
  }
  if (input.lookupHostedZone && input.hostedZoneName) {
    return route53.HostedZone.fromLookup(scope, HOSTED_ZONE_ID, { domainName: input.hostedZoneName });
  }
  return undefined;
}

/**
 * Resolve an optional custom domain for a CloudFront distribution. Returns `{}`
 * when `domainName` is omitted. Imports `certificateArn` when given, otherwise
 * creates a DNS-validated certificate when a hosted zone is available.
 */
export function resolveCustomDomain(scope: Construct, input: CustomDomainInput): CustomDomainConfig {
  const domainName = input.domainName?.trim();
  if (!domainName) return {};
  const hostedZone = resolveHostedZone(scope, input);
  let certificate: acm.ICertificate | undefined;
  if (input.certificateArn) {
    certificate = acm.Certificate.fromCertificateArn(scope, DOMAIN_CERTIFICATE_ID, input.certificateArn);
  } else if (hostedZone) {
    const region = cdk.Stack.of(scope).region;
    if (!cdk.Token.isUnresolved(region) && region !== "us-east-1") {
      throw new Error(
        `CloudFront certificates must live in us-east-1; stack region is ${region}. Pass certificateArn for a us-east-1 certificate.`,
      );
    }
    certificate = new acm.Certificate(scope, DOMAIN_CERTIFICATE_ID, {
      domainName,
      validation: acm.CertificateValidation.fromDns(hostedZone),
    });
  }
  return { certificate, domainNames: certificate ? [domainName] : undefined, hostedZone };
}

/** Record name relative to the zone (`auth.example.com` in `example.com` gives `auth`). */
export function relativeRecordName(domainName: string, zoneName: string): string {
  return domainName.endsWith(`.${zoneName}`) ? domainName.slice(0, -(zoneName.length + 1)) : domainName;
}

/** Create Route53 A and AAAA alias records to `distribution` when both a domain and zone exist. */
export function attachAliasRecords(
  scope: Construct,
  distribution: cloudfront.IDistribution,
  domainName?: string,
  hostedZone?: route53.IHostedZone,
): void {
  if (!hostedZone || !domainName) return;
  const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
  const recordName = relativeRecordName(domainName, hostedZone.zoneName);
  new route53.ARecord(scope, ALIAS_A_RECORD_ID, { zone: hostedZone, recordName, target });
  new route53.AaaaRecord(scope, ALIAS_AAAA_RECORD_ID, { zone: hostedZone, recordName, target });
}
