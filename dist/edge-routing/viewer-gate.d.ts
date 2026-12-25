import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import type { Construct } from "constructs";
/**
 * Opt-in sign-in gate for the CloudFront distribution (TASK-0023).
 *
 * CloudFront Functions runtime 2.0 has HMAC and KeyValueStore but no RSA, so the
 * gate verifies a consumer-minted HS256 site cookie whose signing keys live in a
 * KeyValueStore, keyed by the token's `kid`. A distribution allows one function
 * per event type per behavior, so on the default behavior the gate and the SPA
 * rewrite are composed into a single viewer-request function.
 */
export interface ViewerGateProps {
    /** Where an unsigned page request is redirected; must be an ungated (uncached API) path. */
    readonly signInPath: string;
    /** Cookie holding the compact HS256 JWT. Default `site_session`. */
    readonly cookieName?: string;
    /** Paths that answer `401` instead of a redirect (`/data/*` is a prefix, else exact). */
    readonly jsonPathPatterns?: readonly string[];
    /** Construct ID of the created `KeyValueStore`. Default `ViewerGateKeys`. */
    readonly keyValueStoreId?: string;
    /** Construct ID of the gate-only function for cached API behaviors. Default `ViewerGateCachedFunction`. */
    readonly cachedFunctionId?: string;
}
export interface ViewerGateResult {
    /** Signing keys: `kid` -> HMAC secret. Seed with `aws cloudfront-keyvaluestore put-key`. */
    readonly keyValueStore: cloudfront.KeyValueStore;
    /** The composed gate + SPA rewrite on the default behavior. */
    readonly function: cloudfront.Function;
    /** The gate-only function on cached API behaviors, when there are any. */
    readonly cachedFunction?: cloudfront.Function;
}
export declare const DEFAULT_VIEWER_GATE_COOKIE = "site_session";
/** CloudFront Functions maximum code size. */
export declare const CLOUDFRONT_FUNCTION_MAX_BYTES = 10240;
/** True when `path` matches a CloudFront-style pattern (`/x/*` is a prefix, otherwise exact). */
export declare function matchesPathPattern(path: string, pattern: string): boolean;
export interface ViewerGateCodeOptions {
    readonly keyValueStoreId: string;
    readonly cookieName: string;
    readonly signInPath: string;
    readonly jsonPathPatterns: readonly string[];
    /** Apply the SPA rewrite after the gate (default behavior only). */
    readonly rewrite: boolean;
}
/** The `cloudfront-js-2.0` viewer-request code. `keyValueStoreId` may be a CDK token. */
export declare function viewerGateCode(options: ViewerGateCodeOptions): string;
/** Validate props against the distribution's ungated paths; throws on a misconfiguration. */
export declare function resolveViewerGate(gate: ViewerGateProps, ungatedPatterns: readonly string[]): Required<Pick<ViewerGateProps, "signInPath" | "cookieName" | "jsonPathPatterns">>;
/** Create a `cloudfront-js-2.0` gate function bound to the store. */
export declare function createGateFunction(scope: Construct, id: string, keyValueStore: cloudfront.KeyValueStore, options: Omit<ViewerGateCodeOptions, "keyValueStoreId">): cloudfront.Function;
