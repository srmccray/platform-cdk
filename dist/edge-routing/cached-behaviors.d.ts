import * as cdk from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import type { Construct } from "constructs";
/** A cached API behavior (e.g. JWKS under `/.well-known/*`) with its own cache policy. */
export interface CachedBehaviorSpec {
    /** Construct ID of the created `CachePolicy` (identity: `JwksEdgeCachePolicy`). */
    readonly cachePolicyId: string;
    readonly minTtl: cdk.Duration;
    readonly defaultTtl: cdk.Duration;
    readonly maxTtl: cdk.Duration;
    /** Default `ALLOW_GET_HEAD_OPTIONS`. */
    readonly allowedMethods?: cloudfront.AllowedMethods;
    /** Default `true`. */
    readonly enableAcceptEncodingGzip?: boolean;
    /** Default `true`. */
    readonly enableAcceptEncodingBrotli?: boolean;
}
export type CachedBehaviorSpecs = Readonly<Record<string, CachedBehaviorSpec>>;
/** Create one cache policy per spec and the matching behaviors toward `origin`. */
export declare function buildCachedBehaviors(scope: Construct, origin: cloudfront.IOrigin, specs?: CachedBehaviorSpecs): Record<string, cloudfront.BehaviorOptions>;
