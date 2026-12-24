import * as cdk from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { resolveStage, suppressNagRules } from "../core";

/**
 * Paths excluded from the Lambda Docker build context (identity-service's
 * list, minus its `portal/` SPA directory). Keeps secrets, VCS metadata,
 * virtualenvs, build output, and IaC out of the image and its asset hash.
 */
export const DEFAULT_DOCKER_ASSET_EXCLUDES: readonly string[] = Object.freeze([
  "infra", "infra/**", "infra/.cdk.out", "infra/.cdk.out/**", "infra/node_modules", "infra/node_modules/**",
  "tests", "tests/**", "docs", "docs/**", "site", "site/**", "dist", "dist/**", "examples", "examples/**",
  "config", "config/**", "node_modules", "node_modules/**", ".venv", ".venv/**", ".worktrees", ".worktrees/**",
  ".git", ".git/**", ".specops", ".specops/**", ".spec-ops", ".spec-ops/**", ".pytest_cache", ".pytest_cache/**",
  ".hypothesis", ".hypothesis/**", ".mutmut-cache", ".mutmut-cache/**", ".cdk.out", ".cdk.out/**", ".neon",
  "*.md", ".env*", "**/__pycache__", "**/__pycache__/**",
]);

/**
 * Docker excludes with service-specific paths **first** (identity-service
 * passes `["portal", "portal/**"]` to reproduce its list order exactly).
 * Defaults are never removed; duplicates are dropped.
 */
export function dockerAssetExcludes(...extra: string[]): string[] {
  return [...new Set([...extra, ...DEFAULT_DOCKER_ASSET_EXCLUDES])];
}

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
export function createSiteBucket(scope: Construct, props: SiteBucketProps = {}): s3.Bucket {
  const removalPolicy = props.removalPolicy ?? cdk.RemovalPolicy.DESTROY;
  const bucket = new s3.Bucket(scope, props.id ?? "SiteBucket", {
    blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
    encryption: s3.BucketEncryption.S3_MANAGED,
    ...(props.enforceSSL === false ? {} : { enforceSSL: true }),
    removalPolicy,
    autoDeleteObjects: (props.autoDeleteObjects ?? true) && removalPolicy === cdk.RemovalPolicy.DESTROY,
  });
  suppressNagRules(bucket, [
    {
      id: "AwsSolutions-S1",
      reason: "Static SPA assets are public via CloudFront and rebuilt by CI; server access logs exceed the idle cost target.",
    },
    ...(props.enforceSSL === false
      ? [{ id: "AwsSolutions-S10", reason: "enforceSSL is disabled only to keep a live stack's cutover zero-diff; enable it in a follow-up change." }]
      : []),
  ]);
  return bucket;
}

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
export function createApiRepository(scope: Construct, props: ApiRepositoryProps): ecr.Repository {
  const { nameSuffix } = resolveStage(props.stage);
  const repositoryName = props.repositoryName ?? `${props.serviceName}-api${nameSuffix}`;
  const maxImageCount = props.maxImageCount ?? 10;
  if (!Number.isInteger(maxImageCount) || maxImageCount < 1) throw new Error("maxImageCount must be a positive integer");
  const repository = new ecr.Repository(scope, props.id ?? "ApiRepository", {
    repositoryName,
    imageScanOnPush: true,
    removalPolicy: cdk.RemovalPolicy.RETAIN,
    lifecycleRules: [{ maxImageCount, description: `Retain latest ${maxImageCount} Lambda container images` }],
  });
  if (props.lambdaFunctionNamePattern !== false) {
    allowLambdaServicePull(repository, props.lambdaFunctionNamePattern ?? `${repositoryName}*`);
  }
  return repository;
}

/** Let the Lambda service pull images for functions matching `functionNamePattern` in this account/region. */
export function allowLambdaServicePull(repository: ecr.IRepository, functionNamePattern: string): void {
  const stack = cdk.Stack.of(repository);
  repository.addToResourcePolicy(
    new iam.PolicyStatement({
      principals: [new iam.ServicePrincipal("lambda.amazonaws.com")],
      actions: ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"],
      conditions: {
        StringLike: { "aws:sourceArn": `arn:aws:lambda:${stack.region}:${stack.account}:function:${functionNamePattern}` },
      },
    }),
  );
}
