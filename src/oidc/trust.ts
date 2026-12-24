import * as iam from "aws-cdk-lib/aws-iam";

export const GITHUB_OIDC_HOST = "token.actions.githubusercontent.com";

export interface GitHubRepoRef {
  readonly owner: string;
  readonly name: string;
}

/** Parse `owner/name`, rejecting anything that is not exactly two non-empty segments. */
export function parseGitHubRepo(githubRepo: string): GitHubRepoRef {
  const parts = githubRepo.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1] || /[\s*:]/.test(githubRepo)) {
    throw new Error(`githubRepo must be "owner/name", got "${githubRepo}"`);
  }
  return { owner: parts[0], name: parts[1] };
}

export function githubOidcProviderArn(account: string): string {
  return `arn:aws:iam::${account}:oidc-provider/${GITHUB_OIDC_HOST}`;
}

/**
 * `sub` claim patterns: the classic `repo:owner/name:*` form plus GitHub's
 * immutable-ID form `repo:owner@*\/name@*:*` used by both consumer stacks.
 */
export function githubSubjectPatterns(githubRepo: string): string[] {
  const { owner, name } = parseGitHubRepo(githubRepo);
  return [`repo:${githubRepo}:*`, `repo:${owner}@*/${name}@*:*`];
}

/** Federated principal trusting only GitHub Actions OIDC tokens for one repository. */
export function githubOidcPrincipal(account: string, githubRepo: string): iam.FederatedPrincipal {
  return new iam.FederatedPrincipal(
    githubOidcProviderArn(account),
    {
      StringEquals: { [`${GITHUB_OIDC_HOST}:aud`]: "sts.amazonaws.com" },
      StringLike: { [`${GITHUB_OIDC_HOST}:sub`]: githubSubjectPatterns(githubRepo) },
    },
    "sts:AssumeRoleWithWebIdentity",
  );
}
