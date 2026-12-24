import * as cdk from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
/**
 * Paths excluded from the Lambda Docker build context (identity-service's
 * list, minus its `portal/` SPA directory). Keeps secrets, VCS metadata,
 * virtualenvs, build output, and IaC out of the image and its asset hash.
 */
export declare const DEFAULT_DOCKER_ASSET_EXCLUDES: readonly string[];
/**
 * Docker excludes with service-specific paths **first** (identity-service
 * passes `["portal", "portal/**"]` to reproduce its list order exactly).
 * Defaults are never removed; duplicates are dropped.
 */
export declare function dockerAssetExcludes(...extra: string[]): string[];
export interface SiteBucketProps {
    /** Construct ID (logical ID prefix). Default `SiteBucket`; identity uses `PortalBucket`. */
    readonly id?: string;
    /** Deny non-TLS requests. Default `true` (identity-service currently `false`). */
    readonly enforceSSL?: boolean;
    /** Default `DESTROY`: the bucket only holds CI-built static assets. */
    readonly removalPolicy?: cdk.RemovalPolicy;
    /** Default `true` (paired with `DESTROY`). */
    readonly autoDeleteObjects?: boolean;
}
/** Private static-site bucket: all public access blocked, S3-managed encryption. */
export declare function createSiteBucket(scope: Construct, props?: SiteBucketProps): s3.Bucket;
export interface ApiRepositoryProps {
    /** Service slug; repository name defaults to `<serviceName>-api[-stage]`. */
    readonly serviceName: string;
    readonly stage?: string;
    readonly repositoryName?: string;
    /** Construct ID. Default `ApiRepository`. */
    readonly id?: string;
    /** Lifecycle cap on stored images. Default `10`. */
    readonly maxImageCount?: number;
    /**
     * Lambda function-name pattern allowed to pull (`aws:sourceArn`). Default
     * `<repositoryName>*`; identity-service uses `*`. Pass `false` to let
     * `createContainerFunction({ lambdaServicePullPattern })` add it after the
     * function (movie-ranking-v2 statement order).
     */
    readonly lambdaFunctionNamePattern?: string | false;
}
/** Private ECR repository for the Lambda image: scan on push, retained, lifecycle-capped. */
export declare function createApiRepository(scope: Construct, props: ApiRepositoryProps): ecr.Repository;
/** Let the Lambda service pull images for functions matching `functionNamePattern` in this account/region. */
export declare function allowLambdaServicePull(repository: ecr.IRepository, functionNamePattern: string): void;
