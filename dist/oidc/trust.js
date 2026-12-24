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
exports.GITHUB_OIDC_HOST = void 0;
exports.parseGitHubRepo = parseGitHubRepo;
exports.githubOidcProviderArn = githubOidcProviderArn;
exports.githubSubjectPatterns = githubSubjectPatterns;
exports.githubOidcPrincipal = githubOidcPrincipal;
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
exports.GITHUB_OIDC_HOST = "token.actions.githubusercontent.com";
/** Parse `owner/name`, rejecting anything that is not exactly two non-empty segments. */
function parseGitHubRepo(githubRepo) {
    const parts = githubRepo.split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1] || /[\s*:]/.test(githubRepo)) {
        throw new Error(`githubRepo must be "owner/name", got "${githubRepo}"`);
    }
    return { owner: parts[0], name: parts[1] };
}
function githubOidcProviderArn(account) {
    return `arn:aws:iam::${account}:oidc-provider/${exports.GITHUB_OIDC_HOST}`;
}
/**
 * `sub` claim patterns: the classic `repo:owner/name:*` form plus GitHub's
 * immutable-ID form `repo:owner@*\/name@*:*` used by both consumer stacks.
 */
function githubSubjectPatterns(githubRepo) {
    const { owner, name } = parseGitHubRepo(githubRepo);
    return [`repo:${githubRepo}:*`, `repo:${owner}@*/${name}@*:*`];
}
/** Federated principal trusting only GitHub Actions OIDC tokens for one repository. */
function githubOidcPrincipal(account, githubRepo) {
    return new iam.FederatedPrincipal(githubOidcProviderArn(account), {
        StringEquals: { [`${exports.GITHUB_OIDC_HOST}:aud`]: "sts.amazonaws.com" },
        StringLike: { [`${exports.GITHUB_OIDC_HOST}:sub`]: githubSubjectPatterns(githubRepo) },
    }, "sts:AssumeRoleWithWebIdentity");
}
