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
exports.PREFLIGHT_ROLE_ID = exports.DEPLOY_ROLE_ID = void 0;
exports.createGitHubDeployRole = createGitHubDeployRole;
exports.createGitHubPreflightRole = createGitHubPreflightRole;
const cdk = __importStar(require("aws-cdk-lib"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const core_1 = require("../core");
const policy_1 = require("./policy");
const trust_1 = require("./trust");
exports.DEPLOY_ROLE_ID = "GitHubActionsDeployRole";
exports.PREFLIGHT_ROLE_ID = "GitHubActionsPreflightRole";
function policyScope(scope, props) {
    const stack = cdk.Stack.of(scope);
    return {
        account: stack.account,
        region: stack.region,
        stackNamePattern: props.stackNamePattern,
        legacyWildcardScopes: props.legacyWildcardScopes,
        cdkQualifier: props.cdkQualifier,
    };
}
function requireServiceName(serviceName) {
    const name = serviceName.trim();
    if (!name)
        throw new Error("serviceName is required");
    return name;
}
/**
 * Scope-attaching factory (ADR-0013): the role is created directly on `scope`,
 * so its logical ID is exactly `GitHubActionsDeployRole` with no nesting prefix.
 */
function createGitHubDeployRole(scope, props) {
    const serviceName = requireServiceName(props.serviceName);
    (0, trust_1.parseGitHubRepo)(props.githubRepo);
    const { nameSuffix } = (0, core_1.resolveStage)(props.stage);
    const policy = policyScope(scope, props);
    const role = new iam.Role(scope, exports.DEPLOY_ROLE_ID, {
        roleName: props.roleName ?? `${serviceName}-deploy${nameSuffix}`,
        assumedBy: (0, trust_1.githubOidcPrincipal)(policy.account, props.githubRepo),
    });
    if (props.targets.kind === "resources") {
        props.targets.bucket.grantReadWrite(role);
        props.targets.repository.grantPullPush(role);
    }
    for (const statement of (0, policy_1.buildDeployPolicyStatements)(policy, props.ssmParameterPrefix, props.targets)) {
        role.addToPolicy(statement);
    }
    (0, core_1.suppressNagRules)(role, [
        {
            id: "AwsSolutions-IAM5",
            reason: "CDK deploys need wildcard-scoped assets, stacks and ecr:GetAuthorizationToken; every pattern is prefixed with this service name or the CDK qualifier.",
        },
    ]);
    return role;
}
/** Read-only preflight role for `platform-ci aws-preflight` IAM simulation. */
function createGitHubPreflightRole(scope, props) {
    const serviceName = requireServiceName(props.serviceName);
    (0, trust_1.parseGitHubRepo)(props.githubRepo);
    const { nameSuffix } = (0, core_1.resolveStage)(props.stage);
    const policy = policyScope(scope, props);
    const role = new iam.Role(scope, exports.PREFLIGHT_ROLE_ID, {
        roleName: props.roleName ?? `${serviceName}-preflight${nameSuffix}`,
        assumedBy: (0, trust_1.githubOidcPrincipal)(policy.account, props.githubRepo),
    });
    for (const statement of (0, policy_1.buildPreflightPolicyStatements)(policy, serviceName)) {
        role.addToPolicy(statement);
    }
    (0, core_1.suppressNagRules)(role, [
        {
            id: "AwsSolutions-IAM5",
            reason: "IAM policy simulation and read-only describe actions cannot be resource-scoped; the preflight role never mutates resources.",
        },
    ]);
    return role;
}
