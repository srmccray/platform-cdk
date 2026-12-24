import * as cdk from "aws-cdk-lib";
import type * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import { suppressNagRules } from "../core";
import { createGitHubDeployRole, createGitHubPreflightRole } from "./roles";

export interface GitHubOidcRoleStackProps extends cdk.StackProps {
  /** Service slug used in role names and default patterns, e.g. `movie-ranking-v2`. */
  readonly serviceName: string;
  /** `owner/name` of the repository allowed to assume the roles. */
  readonly githubRepo: string;
  /** Application stack name prefix; roles may describe stacks `<prefix>*`. */
  readonly stackNamePrefix: string;
  /** SSM parameter prefix the deploy role may read (slashes are trimmed). */
  readonly ssmParameterPrefix: string;
  readonly stage?: string;
  /** Default: `<stackNamePrefix lowercased>-*` (CDK-generated bucket names). */
  readonly bucketNamePattern?: string;
  /** Default: `<serviceName>-api*`. */
  readonly ecrRepoPattern?: string;
  /** Default: `<serviceName>-api*`. */
  readonly lambdaFunctionPattern?: string;
  /** Default: `*` (any distribution in the account). */
  readonly distributionId?: string;
  /** CDK bootstrap qualifier, default `hnb659fds`. */
  readonly cdkQualifier?: string;
}

/**
 * Standalone GitHub Actions OIDC bootstrap stack (ADR-0015): deploy once,
 * before the application stack, and feed `DeployRoleArn` / `PreflightRoleArn`
 * into platform-ci's reusable deploy workflow.
 */
export class GitHubOidcRoleStack extends cdk.Stack {
  public readonly deployRole: iam.Role;
  public readonly preflightRole: iam.Role;

  constructor(scope: Construct, id: string, props: GitHubOidcRoleStackProps) {
    super(scope, id, props);
    const common = {
      serviceName: props.serviceName,
      githubRepo: props.githubRepo,
      stage: props.stage,
      stackNamePattern: `${props.stackNamePrefix}*`,
      cdkQualifier: props.cdkQualifier,
    };
    this.deployRole = createGitHubDeployRole(this, {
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
    this.preflightRole = createGitHubPreflightRole(this, common);

    const wildcardReason =
      "Patterns are scoped to this service's name prefix because the roles are bootstrapped before the application stack exists; ecr:GetAuthorizationToken cannot be resource-scoped.";
    suppressNagRules(this.deployRole, [{ id: "AwsSolutions-IAM5", reason: wildcardReason }]);
    suppressNagRules(this.preflightRole, [{ id: "AwsSolutions-IAM5", reason: wildcardReason }]);

    new cdk.CfnOutput(this, "DeployRoleArn", { value: this.deployRole.roleArn });
    new cdk.CfnOutput(this, "PreflightRoleArn", { value: this.preflightRole.roleArn });
  }
}
