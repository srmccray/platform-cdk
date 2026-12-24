import type * as ecr from "aws-cdk-lib/aws-ecr";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import type * as s3 from "aws-cdk-lib/aws-s3";
import { cleanSsmPrefix } from "../core";

export const DEFAULT_CDK_QUALIFIER = "hnb659fds";

export const LAMBDA_DEPLOY_ACTIONS = [
  "lambda:UpdateFunctionCode",
  "lambda:GetFunction",
  "lambda:GetFunctionConfiguration",
  "lambda:PublishVersion",
  "lambda:GetAlias",
  "lambda:UpdateAlias",
  "lambda:CreateAlias",
] as const;

export const ECR_PUSH_PULL_ACTIONS = [
  "ecr:BatchCheckLayerAvailability",
  "ecr:BatchGetImage",
  "ecr:CompleteLayerUpload",
  "ecr:GetDownloadUrlForLayer",
  "ecr:GetRepositoryPolicy",
  "ecr:InitiateLayerUpload",
  "ecr:PutImage",
  "ecr:SetRepositoryPolicy",
  "ecr:UploadLayerPart",
] as const;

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

function qualifier(scope: PolicyScope): string {
  return (scope.cdkQualifier || DEFAULT_CDK_QUALIFIER).trim() || DEFAULT_CDK_QUALIFIER;
}

function stackArn(scope: PolicyScope): string {
  return `arn:aws:cloudformation:${scope.region}:${scope.account}:stack/${scope.stackNamePattern}/*`;
}

/**
 * Explicit deploy-role statements, in consumer order. For `resources` targets
 * the bucket/repository grants are applied separately by the role factory.
 */
export function buildDeployPolicyStatements(
  scope: PolicyScope,
  ssmPrefix: string,
  targets: DeployTargets,
): iam.PolicyStatement[] {
  const { account, region } = scope;
  const statements: iam.PolicyStatement[] = [];
  let distributionId: string;
  let lambdaArns: string[];
  if (targets.kind === "resources") {
    statements.push(
      new iam.PolicyStatement({
        actions: ["ecr:GetRepositoryPolicy", "ecr:SetRepositoryPolicy"],
        resources: [targets.repository.repositoryArn],
      }),
    );
    distributionId = targets.distributionId;
    lambdaArns = [targets.fn.functionArn, `${targets.fn.functionArn}:*`];
  } else {
    const bucket = targets.bucketNamePattern.trim();
    const fnArn = `arn:aws:lambda:${region}:${account}:function:${targets.lambdaFunctionPattern}`;
    statements.push(
      new iam.PolicyStatement({
        actions: ["s3:ListBucket", "s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
        resources: [`arn:aws:s3:::${bucket}`, `arn:aws:s3:::${bucket}/*`],
      }),
      // ECR auth tokens cannot be resource-scoped (AWS limitation).
      new iam.PolicyStatement({ actions: ["ecr:GetAuthorizationToken"], resources: ["*"] }),
      new iam.PolicyStatement({
        actions: [...ECR_PUSH_PULL_ACTIONS],
        resources: [`arn:aws:ecr:${region}:${account}:repository/${targets.ecrRepoPattern}`],
      }),
    );
    distributionId = (targets.distributionId || "*").trim();
    lambdaArns = [fnArn, `${fnArn}:*`];
  }
  const cdkRole = scope.legacyWildcardScopes
    ? `arn:aws:iam::${account}:role/cdk-*`
    : `arn:aws:iam::${account}:role/cdk-${qualifier(scope)}-*-role-${account}-${region}`;
  statements.push(
    new iam.PolicyStatement({
      actions: ["cloudfront:CreateInvalidation"],
      resources: [`arn:aws:cloudfront::${account}:distribution/${distributionId}`],
    }),
    new iam.PolicyStatement({ actions: [...LAMBDA_DEPLOY_ACTIONS], resources: lambdaArns }),
    new iam.PolicyStatement({
      actions: ["ssm:GetParameter", "ssm:GetParametersByPath"],
      resources: [`arn:aws:ssm:${region}:${account}:parameter/${cleanSsmPrefix(ssmPrefix)}/*`],
    }),
    new iam.PolicyStatement({ actions: ["sts:AssumeRole"], resources: [cdkRole] }),
    new iam.PolicyStatement({
      actions: ["cloudformation:DescribeStacks"],
      resources: [stackArn(scope)],
    }),
  );
  return statements;
}

/** Read-only preflight statements (IAM simulation, stack inspection, CDK lookups). */
export function buildPreflightPolicyStatements(
  scope: PolicyScope,
  serviceName: string,
  deployRoleNamePattern = `${serviceName}-deploy*`,
): iam.PolicyStatement[] {
  const { account, region } = scope;
  const q = qualifier(scope);
  const inspectRole = [
    "iam:SimulatePrincipalPolicy",
    "iam:GetRole",
    "iam:GetRolePolicy",
    "iam:ListRolePolicies",
    "iam:ListAttachedRolePolicies",
  ];
  const statements = [
    new iam.PolicyStatement({
      actions: [
        "cloudformation:DescribeStacks",
        "cloudformation:DescribeStackEvents",
        "cloudformation:DescribeStackResources",
        "cloudformation:GetTemplate",
      ],
      resources: [stackArn(scope)],
    }),
  ];
  const deployRoleArn = `arn:aws:iam::${account}:role/${deployRoleNamePattern}`;
  if (scope.legacyWildcardScopes) {
    statements.push(
      new iam.PolicyStatement({
        actions: [...inspectRole, "iam:GetPolicy", "iam:GetPolicyVersion"],
        resources: [deployRoleArn, `arn:aws:iam::${account}:policy/*`],
      }),
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [`arn:aws:iam::${account}:role/cdk-*-lookup-role-*`],
      }),
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter"],
        resources: [`arn:aws:ssm:${region}:${account}:parameter/cdk-bootstrap/*`],
      }),
    );
    return statements;
  }
  statements.push(
    new iam.PolicyStatement({ actions: inspectRole, resources: [deployRoleArn] }),
    new iam.PolicyStatement({
      actions: ["iam:GetPolicy", "iam:GetPolicyVersion"],
      resources: [`arn:aws:iam::${account}:policy/${serviceName}-*`],
    }),
    new iam.PolicyStatement({
      actions: ["sts:AssumeRole"],
      resources: [`arn:aws:iam::${account}:role/cdk-${q}-lookup-role-${account}-${region}`],
    }),
    new iam.PolicyStatement({
      actions: ["ssm:GetParameter"],
      resources: [`arn:aws:ssm:${region}:${account}:parameter/cdk-bootstrap/${q}/*`],
    }),
  );
  return statements;
}
