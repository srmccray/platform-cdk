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
exports.GitHubOidcRoleStack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const core_1 = require("../core");
const roles_1 = require("./roles");
/**
 * Standalone GitHub Actions OIDC bootstrap stack (ADR-0015): deploy once,
 * before the application stack, and feed `DeployRoleArn` / `PreflightRoleArn`
 * into platform-ci's reusable deploy workflow.
 */
class GitHubOidcRoleStack extends cdk.Stack {
    deployRole;
    preflightRole;
    constructor(scope, id, props) {
        super(scope, id, props);
        const common = {
            serviceName: props.serviceName,
            githubRepo: props.githubRepo,
            stage: props.stage,
            stackNamePattern: `${props.stackNamePrefix}*`,
            cdkQualifier: props.cdkQualifier,
        };
        this.deployRole = (0, roles_1.createGitHubDeployRole)(this, {
            ...common,
            ssmParameterPrefix: props.ssmParameterPrefix,
            targets: {
                kind: "patterns",
                bucketNamePattern: props.bucketNamePattern ?? `${props.stackNamePrefix.toLowerCase()}-*`,
                ecrRepoPattern: props.ecrRepoPattern ?? `${props.serviceName}-api*`,
                lambdaFunctionPattern: props.lambdaFunctionPattern ?? `${props.serviceName}-api*`,
                distributionId: props.distributionId,
            },
        });
        this.preflightRole = (0, roles_1.createGitHubPreflightRole)(this, common);
        const wildcardReason = "Patterns are scoped to this service's name prefix because the roles are bootstrapped before the application stack exists; ecr:GetAuthorizationToken cannot be resource-scoped.";
        (0, core_1.suppressNagRules)(this.deployRole, [{ id: "AwsSolutions-IAM5", reason: wildcardReason }]);
        (0, core_1.suppressNagRules)(this.preflightRole, [{ id: "AwsSolutions-IAM5", reason: wildcardReason }]);
        new cdk.CfnOutput(this, "DeployRoleArn", { value: this.deployRole.roleArn });
        new cdk.CfnOutput(this, "PreflightRoleArn", { value: this.preflightRole.roleArn });
    }
}
exports.GitHubOidcRoleStack = GitHubOidcRoleStack;
