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
export declare const STANDARD_OUTPUT_KEYS: readonly ["SiteBucketName", "DistributionId", "LambdaFunctionName", "EcrRepositoryUri", "DomainUrl", "CloudFrontUrl", "HttpApiEndpoint"];
export type StandardOutputKey = (typeof STANDARD_OUTPUT_KEYS)[number];
/** Legacy key names still read by identity-service's workflows. */
export declare const LEGACY_OUTPUT_KEYS: Readonly<{
    readonly SiteBucketName: "PortalBucketName";
    readonly DomainUrl: "CustomDomainUrl";
    readonly HttpApiEndpoint: "HttpApiUrl";
}>;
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
export declare function emitStandardOutputs(scope: Construct, props: StandardOutputsProps): Record<string, string>;
