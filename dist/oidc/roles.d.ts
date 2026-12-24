import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import { type DeployTargets } from "./policy";
export declare const DEPLOY_ROLE_ID = "GitHubActionsDeployRole";
export declare const PREFLIGHT_ROLE_ID = "GitHubActionsPreflightRole";
export interface GitHubRoleBaseProps {
    /** Service slug used in role names, e.g. `identity-service`. */
    readonly serviceName: string;
    /** `owner/name` of the repository allowed to assume the role. */
    readonly githubRepo: string;
    readonly stage?: string;
    /** Override the physical role name (default `<serviceName>-deploy|preflight[-stage]`). */
    readonly roleName?: string;
    /** Stack name (e.g. `stack.stackName`) or pattern (e.g. `MyStack*`). */
    readonly stackNamePattern: string;
    readonly legacyWildcardScopes?: boolean;
    readonly cdkQualifier?: string;
}
export interface GitHubDeployRoleProps extends GitHubRoleBaseProps {
    readonly ssmParameterPrefix: string;
    readonly targets: DeployTargets;
}
export type GitHubPreflightRoleProps = GitHubRoleBaseProps;
/**
 * Scope-attaching factory (ADR-0013): the role is created directly on `scope`,
 * so its logical ID is exactly `GitHubActionsDeployRole` with no nesting prefix.
 */
export declare function createGitHubDeployRole(scope: Construct, props: GitHubDeployRoleProps): iam.Role;
/** Read-only preflight role for `platform-ci aws-preflight` IAM simulation. */
export declare function createGitHubPreflightRole(scope: Construct, props: GitHubPreflightRoleProps): iam.Role;
