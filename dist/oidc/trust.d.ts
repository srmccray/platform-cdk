import * as iam from "aws-cdk-lib/aws-iam";
export declare const GITHUB_OIDC_HOST = "token.actions.githubusercontent.com";
export interface GitHubRepoRef {
    readonly owner: string;
    readonly name: string;
}
/** Parse `owner/name`, rejecting anything that is not exactly two non-empty segments. */
export declare function parseGitHubRepo(githubRepo: string): GitHubRepoRef;
export declare function githubOidcProviderArn(account: string): string;
/**
 * `sub` claim patterns: the classic `repo:owner/name:*` form plus GitHub's
 * immutable-ID form `repo:owner@*\/name@*:*` used by both consumer stacks.
 */
export declare function githubSubjectPatterns(githubRepo: string): string[];
/** Federated principal trusting only GitHub Actions OIDC tokens for one repository. */
export declare function githubOidcPrincipal(account: string, githubRepo: string): iam.FederatedPrincipal;
