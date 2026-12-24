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
exports.DEFAULT_DOCKER_ASSET_EXCLUDES = void 0;
exports.dockerAssetExcludes = dockerAssetExcludes;
exports.createSiteBucket = createSiteBucket;
exports.createApiRepository = createApiRepository;
exports.allowLambdaServicePull = allowLambdaServicePull;
const cdk = __importStar(require("aws-cdk-lib"));
const ecr = __importStar(require("aws-cdk-lib/aws-ecr"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const s3 = __importStar(require("aws-cdk-lib/aws-s3"));
const core_1 = require("../core");
/**
 * Paths excluded from the Lambda Docker build context (identity-service's
 * list, minus its `portal/` SPA directory). Keeps secrets, VCS metadata,
 * virtualenvs, build output, and IaC out of the image and its asset hash.
 */
exports.DEFAULT_DOCKER_ASSET_EXCLUDES = Object.freeze([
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
function dockerAssetExcludes(...extra) {
    return [...new Set([...extra, ...exports.DEFAULT_DOCKER_ASSET_EXCLUDES])];
}
/** Private static-site bucket: all public access blocked, S3-managed encryption. */
function createSiteBucket(scope, props = {}) {
    const removalPolicy = props.removalPolicy ?? cdk.RemovalPolicy.DESTROY;
    const bucket = new s3.Bucket(scope, props.id ?? "SiteBucket", {
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        encryption: s3.BucketEncryption.S3_MANAGED,
        ...(props.enforceSSL === false ? {} : { enforceSSL: true }),
        removalPolicy,
        autoDeleteObjects: (props.autoDeleteObjects ?? true) && removalPolicy === cdk.RemovalPolicy.DESTROY,
    });
    (0, core_1.suppressNagRules)(bucket, [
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
/** Private ECR repository for the Lambda image: scan on push, retained, lifecycle-capped. */
function createApiRepository(scope, props) {
    const { nameSuffix } = (0, core_1.resolveStage)(props.stage);
    const repositoryName = props.repositoryName ?? `${props.serviceName}-api${nameSuffix}`;
    const maxImageCount = props.maxImageCount ?? 10;
    if (!Number.isInteger(maxImageCount) || maxImageCount < 1)
        throw new Error("maxImageCount must be a positive integer");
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
function allowLambdaServicePull(repository, functionNamePattern) {
    const stack = cdk.Stack.of(repository);
    repository.addToResourcePolicy(new iam.PolicyStatement({
        principals: [new iam.ServicePrincipal("lambda.amazonaws.com")],
        actions: ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"],
        conditions: {
            StringLike: { "aws:sourceArn": `arn:aws:lambda:${stack.region}:${stack.account}:function:${functionNamePattern}` },
        },
    }));
}
