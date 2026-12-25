import * as assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import {
  CLOUDFRONT_FUNCTION_MAX_BYTES,
  type EdgeRoutingProps,
  createEdgeRouting,
  matchesPathPattern,
} from "../src";
import { liveAlias, siteBucket } from "./support/stacks";
import { synth, synthWithNag } from "./support/synth";

const KVS_ID = "kvs-under-test";
const SIGN_IN = "/api/v1/auth/resume";
const NOW_S = Math.floor(Date.now() / 1000);

type CfnResource = { Type: string; Properties: Record<string, unknown> };
type Viewer = { uri: string; cookies?: Record<string, { value: string }>; querystring?: Record<string, unknown> };
type Handler = (event: { request: Viewer }) => Promise<Record<string, unknown>>;

function gatedEdge(extra: Partial<EdgeRoutingProps> = {}) {
  return (stack: cdk.Stack) =>
    createEdgeRouting(stack, {
      serviceName: "gated-site",
      siteBucket: siteBucket(stack),
      apiHandler: liveAlias(stack),
      viewerGate: { signInPath: SIGN_IN, cookieName: "lw_site", jsonPathPatterns: ["/data/*"] },
      ...extra,
    });
}

function resourcesOfType(template: { toJSON(): unknown }, type: string): Record<string, CfnResource> {
  const resources = (template.toJSON() as { Resources: Record<string, CfnResource> }).Resources;
  return Object.fromEntries(Object.entries(resources).filter(([, r]) => r.Type === type));
}

/** Resolve the synthesized FunctionCode (an Fn::Join around the store id) to plain source. */
function resolveCode(code: unknown): string {
  if (typeof code === "string") return code;
  const [sep, parts] = (code as { "Fn::Join": [string, unknown[]] })["Fn::Join"];
  return parts.map((part) => (typeof part === "string" ? part : KVS_ID)).join(sep);
}

/** Load the code exactly as synthesized, with Node crypto and an in-memory KeyValueStore. */
function loadHandler(source: string, keys: Record<string, string>): Handler {
  const body = source
    .replace("import crypto from 'crypto';", "")
    .replace("import cf from 'cloudfront';", "");
  const cf = {
    kvs(id: string) {
      assert.equal(id, KVS_ID, "the function addresses the associated store");
      return {
        async get(key: string): Promise<string> {
          if (!(key in keys)) throw new Error(`key not found: ${key}`);
          return keys[key];
        },
      };
    },
  };
  return new Function("crypto", "cf", "Buffer", `${body}\nreturn handler;`)(crypto, cf, Buffer) as Handler;
}

function synthesizedGate(): { main: string; template: ReturnType<typeof synth>["template"] } {
  const { template } = synth(gatedEdge());
  const fns = resourcesOfType(template, "AWS::CloudFront::Function");
  const [main] = Object.entries(fns).filter(([id]) => id.startsWith("SpaRewriteFunction"));
  return { main: resolveCode(main[1].Properties.FunctionCode), template };
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function mint(key: string, { kid = "k1", exp = NOW_S + 3600, alg = "HS256" } = {}): string {
  const unsigned = `${b64({ alg, kid })}.${b64({ sub: "owner", exp })}`;
  return `${unsigned}.${crypto.createHmac("sha256", key).update(unsigned).digest("base64url")}`;
}

const KEYS = { k1: "first-signing-secret-0123456789abcdef" };
const withCookie = (uri: string, token?: string): Viewer => ({
  uri,
  ...(token ? { cookies: { lw_site: { value: token } } } : {}),
});

describe("createEdgeRouting viewerGate", () => {
  it("Viewer gate redirects unsigned page requests and rejects unsigned JSON with 401", async () => {
    const handler = loadHandler(synthesizedGate().main, KEYS);
    const page = await handler({ request: withCookie("/history") });
    assert.equal(page.statusCode, 302);
    assert.deepEqual(page.headers, {
      location: { value: `${SIGN_IN}?return_to=%2Fhistory` },
      "cache-control": { value: "no-store" },
    });
    const json = await handler({ request: withCookie("/data/now.json") });
    assert.equal(json.statusCode, 401);
    assert.deepEqual(json.headers, { "cache-control": { value: "no-store" } });
    const query = await handler({
      request: {
        uri: "/history",
        querystring: { day: { value: "2026-12-25" }, tag: { value: "a", multiValue: [{ value: "a" }, { value: "b" }] } },
      },
    });
    assert.equal(
      (query.headers as Record<string, { value: string }>).location.value,
      `${SIGN_IN}?return_to=${encodeURIComponent("/history?day=2026-12-25&tag=a&tag=b")}`,
    );
  });

  it("Viewer gate forwards a valid session cookie through the SPA rewrite", async () => {
    const handler = loadHandler(synthesizedGate().main, KEYS);
    const ok = await handler({ request: withCookie("/history", mint(KEYS.k1)) });
    assert.equal(ok.uri, "/index.html");
    const asset = await handler({ request: withCookie("/assets/app.js", mint(KEYS.k1)) });
    assert.equal(asset.uri, "/assets/app.js");
    const rejected = [
      mint(KEYS.k1, { exp: NOW_S - 1 }),
      mint(KEYS.k1, { kid: "k2" }),
      mint(KEYS.k1, { alg: "none" }),
      mint("some-other-secret"),
      `${mint(KEYS.k1)}.extra`,
      "not-a-token",
      `${b64({ alg: "HS256", kid: "k1" })}.!!!.sig`,
    ];
    for (const token of rejected) {
      const response = await handler({ request: withCookie("/history", token) });
      assert.equal(response.statusCode, 302, token);
    }
  });

  it("Viewer gate leaves API and health behaviors ungated and changes nothing when unset", () => {
    const cached = {
      "/.well-known/*": {
        cachePolicyId: "WellKnownCachePolicy",
        minTtl: cdk.Duration.seconds(0),
        defaultTtl: cdk.Duration.seconds(60),
        maxTtl: cdk.Duration.seconds(300),
      },
    };
    const { template, result } = synth(gatedEdge({ cachedBehaviors: cached }));
    const fns = resourcesOfType(template, "AWS::CloudFront::Function");
    const [store] = Object.keys(resourcesOfType(template, "AWS::CloudFront::KeyValueStore"));
    assert.ok(store?.startsWith("ViewerGateKeys"));
    assert.equal(Object.keys(fns).length, 2);
    for (const fn of Object.values(fns)) {
      const config = fn.Properties.FunctionConfig as { Runtime: string; KeyValueStoreAssociations: unknown };
      assert.equal(config.Runtime, "cloudfront-js-2.0");
      assert.match(JSON.stringify(config.KeyValueStoreAssociations), new RegExp(store));
      assert.ok(Buffer.byteLength(resolveCode(fn.Properties.FunctionCode)) < CLOUDFRONT_FUNCTION_MAX_BYTES);
    }
    const dist = Object.values(resourcesOfType(template, "AWS::CloudFront::Distribution"))[0];
    const config = dist.Properties.DistributionConfig as {
      DefaultCacheBehavior: { FunctionAssociations?: unknown[] };
      CacheBehaviors: { PathPattern: string; FunctionAssociations?: unknown[] }[];
    };
    assert.equal(config.DefaultCacheBehavior.FunctionAssociations?.length, 1);
    const byPattern = Object.fromEntries(config.CacheBehaviors.map((b) => [b.PathPattern, b]));
    assert.equal(byPattern["/.well-known/*"].FunctionAssociations?.length, 1);
    assert.equal(byPattern["/api/*"].FunctionAssociations, undefined);
    assert.equal(byPattern["/healthz"].FunctionAssociations, undefined);
    assert.ok(result.viewerGate?.cachedFunction && result.viewerGate.function === result.spaRewriteFunction);

    const ungated = synth((stack) =>
      createEdgeRouting(stack, { serviceName: "gated-site", siteBucket: siteBucket(stack), apiHandler: liveAlias(stack) }),
    );
    assert.equal(Object.keys(resourcesOfType(ungated.template, "AWS::CloudFront::KeyValueStore")).length, 0);
    assert.equal(ungated.result.viewerGate, undefined);
  });

  it("the cached-behavior gate function never rewrites to the SPA shell", async () => {
    const { template } = synth(
      gatedEdge({
        cachedBehaviors: {
          "/.well-known/*": {
            cachePolicyId: "WellKnownCachePolicy",
            minTtl: cdk.Duration.seconds(0),
            defaultTtl: cdk.Duration.seconds(60),
            maxTtl: cdk.Duration.seconds(300),
          },
        },
      }),
    );
    const fns = resourcesOfType(template, "AWS::CloudFront::Function");
    const [cachedFn] = Object.entries(fns).filter(([id]) => id.startsWith("ViewerGateCachedFunction"));
    const handler = loadHandler(resolveCode(cachedFn[1].Properties.FunctionCode), KEYS);
    const ok = await handler({ request: withCookie("/.well-known/jwks", mint(KEYS.k1)) });
    assert.equal(ok.uri, "/.well-known/jwks");
  });

  it("rejects a sign-in path that the gate itself would cover, and unsafe options", () => {
    assert.throws(() => synth(gatedEdge({ viewerGate: { signInPath: "/login" } })), /would loop/);
    assert.throws(() => synth(gatedEdge({ viewerGate: { signInPath: "api/x" } })), /plain absolute path/);
    assert.throws(() => synth(gatedEdge({ viewerGate: { signInPath: "/api/x'" } })), /plain absolute path/);
    assert.throws(
      () => synth(gatedEdge({ viewerGate: { signInPath: SIGN_IN, cookieName: "bad name" } })),
      /cookieName/,
    );
  });

  it("a gated distribution passes the cdk-nag AwsSolutions suite", () => {
    // The bucket and Lambda are test stand-ins; only the edge resources this task adds are judged.
    const { nagErrors } = synthWithNag(gatedEdge());
    const edge = nagErrors.filter((f) => /SpaRewriteFunction|ViewerGate|SiteDistribution|HttpApi/.test(f.path));
    assert.deepEqual(edge, []);
  });

  it("matchesPathPattern treats a trailing star as a prefix and anything else as exact", () => {
    assert.ok(matchesPathPattern("/api/v1/auth/resume", "/api/*"));
    assert.ok(matchesPathPattern("/healthz", "/healthz"));
    assert.ok(!matchesPathPattern("/healthz/x", "/healthz"));
    assert.ok(!matchesPathPattern("/apix", "/api/*"));
  });

  it("property: any single-character change to a valid token is never forwarded", async () => {
    const handler = loadHandler(synthesizedGate().main, KEYS);
    const token = mint(KEYS.k1);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.";
    await fc.assert(
      fc.asyncProperty(fc.nat(token.length - 1), fc.constantFrom(...alphabet), async (index, char) => {
        fc.pre(token[index] !== char);
        const mutated = token.slice(0, index) + char + token.slice(index + 1);
        const response = await handler({ request: withCookie("/history", mutated) });
        assert.equal(response.statusCode, 302);
      }),
      { numRuns: 300 },
    );
  });

  it("property: a forwarded dotless URI is rewritten to /index.html like the ungated rewrite", async () => {
    const handler = loadHandler(synthesizedGate().main, KEYS);
    const token = mint(KEYS.k1);
    await fc.assert(
      fc.asyncProperty(fc.stringMatching(/^\/[a-z0-9/_-]{0,30}(\.[a-z]{1,4})?$/), async (uri) => {
        const response = await handler({ request: withCookie(uri, token) });
        const expected = uri === "/" || !uri.includes(".") ? "/index.html" : uri;
        assert.equal(response.uri, expected);
      }),
    );
  });
});
