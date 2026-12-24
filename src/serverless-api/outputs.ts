import * as cdk from "aws-cdk-lib";
import type * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import type * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import type * as ecr from "aws-cdk-lib/aws-ecr";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import type * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

/**
 * Output keys consumed by platform-ci `reusable-deploy-serverless.yml`
 * (ADR-0015). Renaming one is not a resource replacement, but it breaks every
 * workflow that reads it.
 */
export const STANDARD_OUTPUT_KEYS = Object.freeze([
  "SiteBucketName",
  "DistributionId",
  "LambdaFunctionName",
  "EcrRepositoryUri",
  "DomainUrl",
  "CloudFrontUrl",
  "HttpApiEndpoint",
] as const);

export type StandardOutputKey = (typeof STANDARD_OUTPUT_KEYS)[number];

/** Legacy key names still read by identity-service's workflows. */
export const LEGACY_OUTPUT_KEYS = Object.freeze({
  SiteBucketName: "PortalBucketName",
  DomainUrl: "CustomDomainUrl",
  HttpApiEndpoint: "HttpApiUrl",
} as const);

export type LegacyAliasableKey = keyof typeof LEGACY_OUTPUT_KEYS;

export interface StandardOutputsProps {
  readonly siteBucket: s3.IBucket;
  readonly distribution: cloudfront.IDistribution;
  readonly fn: lambda.IFunction;
  readonly repository: ecr.IRepository;
  readonly httpApi: apigwv2.IHttpApi;
  /** `DomainUrl` is `https://<domainName>`, else the CloudFront URL. */
  readonly domainName?: string;
  /** Emit these standard keys under their legacy names instead. */
  readonly legacyAliases?: readonly LegacyAliasableKey[];
  /** Standard keys a stack does not emit (identity-service omits `CloudFrontUrl`). */
  readonly omit?: readonly StandardOutputKey[];
  /** Additional outputs, e.g. `{ LambdaAliasName: alias.aliasName }`. */
  readonly extra?: Readonly<Record<string, string>>;
}

/** Emit the platform-ci output contract on `scope` and return key → value. */
export function emitStandardOutputs(scope: Construct, props: StandardOutputsProps): Record<string, string> {
  const cloudFrontUrl = `https://${props.distribution.distributionDomainName}`;
  const values: Record<StandardOutputKey, string> = {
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
  const emitted: Record<string, string> = {};
  for (const key of STANDARD_OUTPUT_KEYS) {
    if (omit.has(key)) continue;
    const name = legacy.has(key as LegacyAliasableKey) ? LEGACY_OUTPUT_KEYS[key as LegacyAliasableKey] : key;
    emitted[name] = values[key];
  }
  for (const [name, value] of Object.entries(props.extra ?? {})) {
    if (name in emitted || (STANDARD_OUTPUT_KEYS as readonly string[]).includes(name)) {
      throw new Error(`extra output ${name} collides with a standard output key`);
    }
    emitted[name] = value;
  }
  for (const [name, value] of Object.entries(emitted)) {
    new cdk.CfnOutput(scope, name, { value });
  }
  return emitted;
}
