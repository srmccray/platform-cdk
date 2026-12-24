import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import { resolveStage, suppressNagRules } from "../core";
import {
  buildDeployPolicyStatements,
  buildPreflightPolicyStatements,
  type DeployTargets,
  type PolicyScope,
} from "./policy";
import { githubOidcPrincipal, parseGitHubRepo } from "./trust";

export const DEPLOY_ROLE_ID = "GitHubActionsDeployRole";
export const PREFLIGHT_ROLE_ID = "GitHubActionsPreflightRole";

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

function policyScope(scope: Construct, props: GitHubRoleBaseProps): PolicyScope {
  const stack = cdk.Stack.of(scope);
  return {
    account: stack.account,
    region: stack.region,
    stackNamePattern: props.stackNamePattern,
    legacyWildcardScopes: props.legacyWildcardScopes,
    cdkQualifier: props.cdkQualifier,
  };
}

function requireServiceName(serviceName: string): string {
  const name = serviceName.trim();
  if (!name) throw new Error("serviceName is required");
  return name;
}

/**
 * Scope-attaching factory (ADR-0013): the role is created directly on `scope`,
 * so its logical ID is exactly `GitHubActionsDeployRole` with no nesting prefix.
 */
export function createGitHubDeployRole(scope: Construct, props: GitHubDeployRoleProps): iam.Role {
  const serviceName = requireServiceName(props.serviceName);
  parseGitHubRepo(props.githubRepo);
  const { nameSuffix } = resolveStage(props.stage);
  const policy = policyScope(scope, props);
  const role = new iam.Role(scope, DEPLOY_ROLE_ID, {
    roleName: props.roleName ?? `${serviceName}-deploy${nameSuffix}`,
    assumedBy: githubOidcPrincipal(policy.account, props.githubRepo),
  });
  if (props.targets.kind === "resources") {
    props.targets.bucket.grantReadWrite(role);
    props.targets.repository.grantPullPush(role);
  }
  for (const statement of buildDeployPolicyStatements(policy, props.ssmParameterPrefix, props.targets)) {
    role.addToPolicy(statement);
  }
  suppressNagRules(role, [
    {
      id: "AwsSolutions-IAM5",
      reason:
        "CDK deploys need wildcard-scoped assets, stacks and ecr:GetAuthorizationToken; every pattern is prefixed with this service name or the CDK qualifier.",
    },
  ]);
  return role;
}

/** Read-only preflight role for `platform-ci aws-preflight` IAM simulation. */
export function createGitHubPreflightRole(
  scope: Construct,
  props: GitHubPreflightRoleProps,
): iam.Role {
  const serviceName = requireServiceName(props.serviceName);
  parseGitHubRepo(props.githubRepo);
  const { nameSuffix } = resolveStage(props.stage);
  const policy = policyScope(scope, props);
  const role = new iam.Role(scope, PREFLIGHT_ROLE_ID, {
    roleName: props.roleName ?? `${serviceName}-preflight${nameSuffix}`,
    assumedBy: githubOidcPrincipal(policy.account, props.githubRepo),
  });
  for (const statement of buildPreflightPolicyStatements(policy, serviceName)) {
    role.addToPolicy(statement);
  }
  suppressNagRules(role, [
    {
      id: "AwsSolutions-IAM5",
      reason: "IAM policy simulation and read-only describe actions cannot be resource-scoped; the preflight role never mutates resources.",
    },
  ]);
  return role;
}
