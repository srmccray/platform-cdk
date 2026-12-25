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

export const DEFAULT_VIEWER_GATE_COOKIE = "site_session";
/** CloudFront Functions maximum code size. */
export const CLOUDFRONT_FUNCTION_MAX_BYTES = 10_240;

/** True when `path` matches a CloudFront-style pattern (`/x/*` is a prefix, otherwise exact). */
export function matchesPathPattern(path: string, pattern: string): boolean {
  return pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern;
}

export interface ViewerGateCodeOptions {
  readonly keyValueStoreId: string;
  readonly cookieName: string;
  readonly signInPath: string;
  readonly jsonPathPatterns: readonly string[];
  /** Apply the SPA rewrite after the gate (default behavior only). */
  readonly rewrite: boolean;
}

/** The `cloudfront-js-2.0` viewer-request code. `keyValueStoreId` may be a CDK token. */
export function viewerGateCode(options: ViewerGateCodeOptions): string {
  const config = JSON.stringify({
    cookieName: options.cookieName,
    signInPath: options.signInPath,
    jsonPathPatterns: options.jsonPathPatterns,
    rewrite: options.rewrite,
  });
  return [
    "import crypto from 'crypto';",
    "import cf from 'cloudfront';",
    `var kvs = cf.kvs('${options.keyValueStoreId}');`,
    `var CONFIG = ${config};`,
    "function decodeSegment(segment) {",
    "  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));",
    "}",
    "function sameString(a, b) {",
    "  if (a.length !== b.length) return false;",
    "  var diff = 0;",
    "  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);",
    "  return diff === 0;",
    "}",
    "async function validSession(request) {",
    "  var cookie = request.cookies && request.cookies[CONFIG.cookieName];",
    "  if (!cookie || !cookie.value) return false;",
    "  var parts = cookie.value.split('.');",
    "  if (parts.length !== 3) return false;",
    "  try {",
    "    var header = decodeSegment(parts[0]);",
    "    var payload = decodeSegment(parts[1]);",
    "    if (!header || header.alg !== 'HS256' || typeof header.kid !== 'string' || !header.kid) return false;",
    "    if (!payload || typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) return false;",
    "    var key = await kvs.get(header.kid);",
    "    var expected = crypto.createHmac('sha256', key).update(parts[0] + '.' + parts[1]).digest('base64url');",
    "    return sameString(expected, parts[2]);",
    "  } catch (e) {",
    "    return false;",
    "  }",
    "}",
    "function isJsonPath(uri) {",
    "  for (var i = 0; i < CONFIG.jsonPathPatterns.length; i++) {",
    "    var p = CONFIG.jsonPathPatterns[i];",
    "    if (p.charAt(p.length - 1) === '*' ? uri.indexOf(p.slice(0, -1)) === 0 : uri === p) return true;",
    "  }",
    "  return false;",
    "}",
    "function target(request) {",
    "  var pairs = [];",
    "  var qs = request.querystring || {};",
    "  for (var k in qs) {",
    "    var entry = qs[k];",
    "    var values = entry.multiValue ? entry.multiValue : [entry];",
    "    for (var j = 0; j < values.length; j++) pairs.push(k + '=' + values[j].value);",
    "  }",
    "  return request.uri + (pairs.length ? '?' + pairs.join('&') : '');",
    "}",
    "async function handler(event) {",
    "  var request = event.request;",
    "  if (!(await validSession(request))) {",
    "    var noStore = { value: 'no-store' };",
    "    if (isJsonPath(request.uri)) {",
    "      return { statusCode: 401, statusDescription: 'Unauthorized', headers: { 'cache-control': noStore } };",
    "    }",
    "    var location = CONFIG.signInPath + '?return_to=' + encodeURIComponent(target(request));",
    "    return { statusCode: 302, statusDescription: 'Found', headers: { location: { value: location }, 'cache-control': noStore } };",
    "  }",
    "  if (CONFIG.rewrite && (request.uri === '/' || request.uri.indexOf('.') === -1)) {",
    "    request.uri = '/index.html';",
    "  }",
    "  return request;",
    "}",
  ].join("\n");
}

/** Validate props against the distribution's ungated paths; throws on a misconfiguration. */
export function resolveViewerGate(
  gate: ViewerGateProps,
  ungatedPatterns: readonly string[],
): Required<Pick<ViewerGateProps, "signInPath" | "cookieName" | "jsonPathPatterns">> {
  const cookieName = gate.cookieName ?? DEFAULT_VIEWER_GATE_COOKIE;
  if (!/^[A-Za-z0-9_-]+$/.test(cookieName)) {
    throw new Error(`viewerGate.cookieName must match [A-Za-z0-9_-]+, got ${JSON.stringify(cookieName)}`);
  }
  if (!gate.signInPath.startsWith("/") || /['"\\\n]/.test(gate.signInPath)) {
    throw new Error(`viewerGate.signInPath must be a plain absolute path, got ${JSON.stringify(gate.signInPath)}`);
  }
  if (!ungatedPatterns.some((pattern) => matchesPathPattern(gate.signInPath, pattern))) {
    throw new Error(
      `viewerGate.signInPath ${gate.signInPath} must be served by an ungated behavior (${ungatedPatterns.join(", ")}), or every sign-in would loop`,
    );
  }
  return { signInPath: gate.signInPath, cookieName, jsonPathPatterns: [...(gate.jsonPathPatterns ?? [])] };
}

/** Create a `cloudfront-js-2.0` gate function bound to the store. */
export function createGateFunction(
  scope: Construct,
  id: string,
  keyValueStore: cloudfront.KeyValueStore,
  options: Omit<ViewerGateCodeOptions, "keyValueStoreId">,
): cloudfront.Function {
  return new cloudfront.Function(scope, id, {
    code: cloudfront.FunctionCode.fromInline(
      viewerGateCode({ ...options, keyValueStoreId: keyValueStore.keyValueStoreId }),
    ),
    runtime: cloudfront.FunctionRuntime.JS_2_0,
    keyValueStore,
  });
}
