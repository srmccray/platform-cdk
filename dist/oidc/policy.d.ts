import type * as ecr from "aws-cdk-lib/aws-ecr";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import type * as s3 from "aws-cdk-lib/aws-s3";
export declare const DEFAULT_CDK_QUALIFIER = "hnb659fds";
export declare const LAMBDA_DEPLOY_ACTIONS: readonly ["lambda:UpdateFunctionCode", "lambda:GetFunction", "lambda:GetFunctionConfiguration", "lambda:PublishVersion", "lambda:GetAlias", "lambda:UpdateAlias", "lambda:CreateAlias"];
export declare const ECR_PUSH_PULL_ACTIONS: readonly ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload", "ecr:GetDownloadUrlForLayer", "ecr:GetRepositoryPolicy", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:SetRepositoryPolicy", "ecr:UploadLayerPart"];
/** Deploy targets as live constructs (inline stacks, e.g. IdentityServiceStack). */
export interface ResourceDeployTargets {
    readonly kind: "resources";
    readonly bucket: s3.IBucket;
    readonly repository: ecr.IRepository;
    readonly fn: lambda.IFunction;
    readonly distributionId: string;
}
/** Deploy targets as name patterns (standalone bootstrap stacks). */
export interface PatternDeployTargets {
    readonly kind: "patterns";
    readonly bucketNamePattern: string;
    readonly ecrRepoPattern: string;
    readonly lambdaFunctionPattern: string;
    /** Defaults to `*`. */
    readonly distributionId?: string;
}
export type DeployTargets = ResourceDeployTargets | PatternDeployTargets;
export interface PolicyScope {
    readonly account: string;
    readonly region: string;
    /** CloudFormation stack name or pattern, e.g. `MyStack` or `MyStack*`. */
    readonly stackNamePattern: string;
    /**
     * Reproduce identity-service's broader `role/cdk-*`, `policy/*`, and
     * `cdk-bootstrap/*` scopes. Defaults to qualifier-scoped least privilege.
     */
    readonly legacyWildcardScopes?: boolean;
    readonly cdkQualifier?: string;
}
/**
 * Explicit deploy-role statements, in consumer order. For `resources` targets
 * the bucket/repository grants are applied separately by the role factory.
 */
export declare function buildDeployPolicyStatements(scope: PolicyScope, ssmPrefix: string, targets: DeployTargets): iam.PolicyStatement[];
/** Read-only preflight statements (IAM simulation, stack inspection, CDK lookups). */
export declare function buildPreflightPolicyStatements(scope: PolicyScope, serviceName: string, deployRoleNamePattern?: string): iam.PolicyStatement[];
