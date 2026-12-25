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
exports.CLOUDFRONT_FUNCTION_MAX_BYTES = exports.DEFAULT_VIEWER_GATE_COOKIE = void 0;
exports.matchesPathPattern = matchesPathPattern;
exports.viewerGateCode = viewerGateCode;
exports.resolveViewerGate = resolveViewerGate;
exports.createGateFunction = createGateFunction;
const cloudfront = __importStar(require("aws-cdk-lib/aws-cloudfront"));
exports.DEFAULT_VIEWER_GATE_COOKIE = "site_session";
/** CloudFront Functions maximum code size. */
exports.CLOUDFRONT_FUNCTION_MAX_BYTES = 10_240;
/** True when `path` matches a CloudFront-style pattern (`/x/*` is a prefix, otherwise exact). */
function matchesPathPattern(path, pattern) {
    return pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern;
}
/** The `cloudfront-js-2.0` viewer-request code. `keyValueStoreId` may be a CDK token. */
function viewerGateCode(options) {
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
function resolveViewerGate(gate, ungatedPatterns) {
    const cookieName = gate.cookieName ?? exports.DEFAULT_VIEWER_GATE_COOKIE;
    if (!/^[A-Za-z0-9_-]+$/.test(cookieName)) {
        throw new Error(`viewerGate.cookieName must match [A-Za-z0-9_-]+, got ${JSON.stringify(cookieName)}`);
    }
    if (!gate.signInPath.startsWith("/") || /['"\\\n]/.test(gate.signInPath)) {
        throw new Error(`viewerGate.signInPath must be a plain absolute path, got ${JSON.stringify(gate.signInPath)}`);
    }
    if (!ungatedPatterns.some((pattern) => matchesPathPattern(gate.signInPath, pattern))) {
        throw new Error(`viewerGate.signInPath ${gate.signInPath} must be served by an ungated behavior (${ungatedPatterns.join(", ")}), or every sign-in would loop`);
    }
    return { signInPath: gate.signInPath, cookieName, jsonPathPatterns: [...(gate.jsonPathPatterns ?? [])] };
}
/** Create a `cloudfront-js-2.0` gate function bound to the store. */
function createGateFunction(scope, id, keyValueStore, options) {
    return new cloudfront.Function(scope, id, {
        code: cloudfront.FunctionCode.fromInline(viewerGateCode({ ...options, keyValueStoreId: keyValueStore.keyValueStoreId })),
        runtime: cloudfront.FunctionRuntime.JS_2_0,
        keyValueStore,
    });
}
