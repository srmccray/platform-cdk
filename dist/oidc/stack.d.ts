import * as cdk from "aws-cdk-lib";
import type * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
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
export declare class GitHubOidcRoleStack extends cdk.Stack {
    readonly deployRole: iam.Role;
    readonly preflightRole: iam.Role;
    constructor(scope: Construct, id: string, props: GitHubOidcRoleStackProps);
}
