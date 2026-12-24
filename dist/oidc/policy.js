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
exports.ECR_PUSH_PULL_ACTIONS = exports.LAMBDA_DEPLOY_ACTIONS = exports.DEFAULT_CDK_QUALIFIER = void 0;
exports.buildDeployPolicyStatements = buildDeployPolicyStatements;
exports.buildPreflightPolicyStatements = buildPreflightPolicyStatements;
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const core_1 = require("../core");
exports.DEFAULT_CDK_QUALIFIER = "hnb659fds";
exports.LAMBDA_DEPLOY_ACTIONS = [
    "lambda:UpdateFunctionCode",
    "lambda:GetFunction",
    "lambda:GetFunctionConfiguration",
    "lambda:PublishVersion",
    "lambda:GetAlias",
    "lambda:UpdateAlias",
    "lambda:CreateAlias",
];
exports.ECR_PUSH_PULL_ACTIONS = [
    "ecr:BatchCheckLayerAvailability",
    "ecr:BatchGetImage",
    "ecr:CompleteLayerUpload",
    "ecr:GetDownloadUrlForLayer",
    "ecr:GetRepositoryPolicy",
    "ecr:InitiateLayerUpload",
    "ecr:PutImage",
    "ecr:SetRepositoryPolicy",
    "ecr:UploadLayerPart",
];
function qualifier(scope) {
    return (scope.cdkQualifier || exports.DEFAULT_CDK_QUALIFIER).trim() || exports.DEFAULT_CDK_QUALIFIER;
}
function stackArn(scope) {
    return `arn:aws:cloudformation:${scope.region}:${scope.account}:stack/${scope.stackNamePattern}/*`;
}
/**
 * Explicit deploy-role statements, in consumer order. For `resources` targets
 * the bucket/repository grants are applied separately by the role factory.
 */
function buildDeployPolicyStatements(scope, ssmPrefix, targets) {
    const { account, region } = scope;
    const statements = [];
    let distributionId;
    let lambdaArns;
    if (targets.kind === "resources") {
        statements.push(new iam.PolicyStatement({
            actions: ["ecr:GetRepositoryPolicy", "ecr:SetRepositoryPolicy"],
            resources: [targets.repository.repositoryArn],
        }));
        distributionId = targets.distributionId;
        lambdaArns = [targets.fn.functionArn, `${targets.fn.functionArn}:*`];
    }
    else {
        const bucket = targets.bucketNamePattern.trim();
        const fnArn = `arn:aws:lambda:${region}:${account}:function:${targets.lambdaFunctionPattern}`;
        statements.push(new iam.PolicyStatement({
            actions: ["s3:ListBucket", "s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
            resources: [`arn:aws:s3:::${bucket}`, `arn:aws:s3:::${bucket}/*`],
        }), 
        // ECR auth tokens cannot be resource-scoped (AWS limitation).
        new iam.PolicyStatement({ actions: ["ecr:GetAuthorizationToken"], resources: ["*"] }), new iam.PolicyStatement({
            actions: [...exports.ECR_PUSH_PULL_ACTIONS],
            resources: [`arn:aws:ecr:${region}:${account}:repository/${targets.ecrRepoPattern}`],
        }));
        distributionId = (targets.distributionId || "*").trim();
        lambdaArns = [fnArn, `${fnArn}:*`];
    }
    const cdkRole = scope.legacyWildcardScopes
        ? `arn:aws:iam::${account}:role/cdk-*`
        : `arn:aws:iam::${account}:role/cdk-${qualifier(scope)}-*-role-${account}-${region}`;
    statements.push(new iam.PolicyStatement({
        actions: ["cloudfront:CreateInvalidation"],
        resources: [`arn:aws:cloudfront::${account}:distribution/${distributionId}`],
    }), new iam.PolicyStatement({ actions: [...exports.LAMBDA_DEPLOY_ACTIONS], resources: lambdaArns }), new iam.PolicyStatement({
        actions: ["ssm:GetParameter", "ssm:GetParametersByPath"],
        resources: [`arn:aws:ssm:${region}:${account}:parameter/${(0, core_1.cleanSsmPrefix)(ssmPrefix)}/*`],
    }), new iam.PolicyStatement({ actions: ["sts:AssumeRole"], resources: [cdkRole] }), new iam.PolicyStatement({
        actions: ["cloudformation:DescribeStacks"],
        resources: [stackArn(scope)],
    }));
    return statements;
}
/** Read-only preflight statements (IAM simulation, stack inspection, CDK lookups). */
function buildPreflightPolicyStatements(scope, serviceName, deployRoleNamePattern = `${serviceName}-deploy*`) {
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
        statements.push(new iam.PolicyStatement({
            actions: [...inspectRole, "iam:GetPolicy", "iam:GetPolicyVersion"],
            resources: [deployRoleArn, `arn:aws:iam::${account}:policy/*`],
        }), new iam.PolicyStatement({
            actions: ["sts:AssumeRole"],
            resources: [`arn:aws:iam::${account}:role/cdk-*-lookup-role-*`],
        }), new iam.PolicyStatement({
            actions: ["ssm:GetParameter"],
            resources: [`arn:aws:ssm:${region}:${account}:parameter/cdk-bootstrap/*`],
        }));
        return statements;
    }
    statements.push(new iam.PolicyStatement({ actions: inspectRole, resources: [deployRoleArn] }), new iam.PolicyStatement({
        actions: ["iam:GetPolicy", "iam:GetPolicyVersion"],
        resources: [`arn:aws:iam::${account}:policy/${serviceName}-*`],
    }), new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [`arn:aws:iam::${account}:role/cdk-${q}-lookup-role-${account}-${region}`],
    }), new iam.PolicyStatement({
        actions: ["ssm:GetParameter"],
        resources: [`arn:aws:ssm:${region}:${account}:parameter/cdk-bootstrap/${q}/*`],
    }));
    return statements;
}
