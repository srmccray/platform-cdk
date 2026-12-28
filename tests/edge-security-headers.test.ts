import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import {
  CSP_REPORT_ONLY_HEADER,
  DEFAULT_PERMISSIONS_POLICY,
  type EdgeRoutingProps,
  RESPONSE_HEADER_MAX_CHARS,
  createEdgeRouting,
} from "../src";
import { liveAlias, siteBucket } from "./support/stacks";
import { synth, synthWithNag } from "./support/synth";

const CSP = "default-src 'self'; object-src 'none'";
type Policy = { Properties: { ResponseHeadersPolicyConfig: Record<string, any> } };
type Behavior = { PathPattern?: string; ResponseHeadersPolicyId?: unknown };

const cached = {
  "/.well-known/*": {
    cachePolicyId: "WellKnownCachePolicy",
    minTtl: cdk.Duration.seconds(0),
    defaultTtl: cdk.Duration.seconds(60),
    maxTtl: cdk.Duration.seconds(300),
  },
};

function edge(extra: Partial<EdgeRoutingProps> = {}) {
  return (stack: cdk.Stack) =>
    createEdgeRouting(stack, {
      serviceName: "headers-site",
      siteBucket: siteBucket(stack),
      apiHandler: liveAlias(stack),
      ...extra,
    });
}

function policies(template: { findResources(t: string): Record<string, unknown> }) {
  return Object.entries(template.findResources("AWS::CloudFront::ResponseHeadersPolicy")) as [
    string,
    Policy,
  ][];
}

function behaviours(template: { findResources(t: string): Record<string, any> }): Behavior[] {
  const dist = Object.values(template.findResources("AWS::CloudFront::Distribution"))[0];
  const config = dist.Properties.DistributionConfig;
  return [config.DefaultCacheBehavior, ...(config.CacheBehaviors ?? [])];
}

describe("createEdgeRouting securityHeaders (TASK-0025)", () => {
  it("Security headers attach one policy to every behaviour", () => {
    const { template, result } = synth(
      edge({ securityHeaders: { contentSecurityPolicy: CSP }, cachedBehaviors: cached }),
    );
    const all = policies(template);
    assert.equal(all.length, 1);
    const [id, policy] = all[0];
    assert.ok(id.startsWith("SecurityHeadersPolicy"));
    const config = policy.Properties.ResponseHeadersPolicyConfig;
    assert.deepEqual(config.SecurityHeadersConfig, {
      ContentSecurityPolicy: { ContentSecurityPolicy: CSP, Override: true },
      StrictTransportSecurity: {
        AccessControlMaxAgeSec: 31536000,
        IncludeSubdomains: true,
        Override: true,
      },
      ContentTypeOptions: { Override: true },
      ReferrerPolicy: { ReferrerPolicy: "strict-origin-when-cross-origin", Override: true },
      FrameOptions: { FrameOption: "DENY", Override: true },
    });
    assert.deepEqual(config.CustomHeadersConfig.Items, [
      { Header: "Permissions-Policy", Value: DEFAULT_PERMISSIONS_POLICY, Override: true },
    ]);
    const list = behaviours(template);
    assert.deepEqual(
      list.map((b) => b.PathPattern ?? "default"),
      ["default", "/.well-known/*", "/api/*", "/healthz"],
    );
    for (const b of list) assert.deepEqual(b.ResponseHeadersPolicyId, { Ref: id });
    assert.ok(result.securityHeadersPolicy);
  });

  it("Report-only sends the policy under the report-only header", () => {
    const { template } = synth(
      edge({
        securityHeaders: {
          contentSecurityPolicy: CSP,
          reportOnly: true,
          permissionsPolicy: "geolocation=()",
          policyId: "CspPolicy",
        },
      }),
    );
    const [[id, policy]] = policies(template);
    assert.ok(id.startsWith("CspPolicy"));
    const config = policy.Properties.ResponseHeadersPolicyConfig;
    assert.equal(config.SecurityHeadersConfig.ContentSecurityPolicy, undefined);
    assert.deepEqual(config.CustomHeadersConfig.Items, [
      { Header: "Permissions-Policy", Value: "geolocation=()", Override: true },
      { Header: CSP_REPORT_ONLY_HEADER, Value: CSP, Override: true },
    ]);
  });

  it("Leaving the prop out changes nothing", () => {
    const { template, result } = synth(edge({ cachedBehaviors: cached }));
    assert.equal(policies(template).length, 0);
    for (const b of behaviours(template)) assert.equal(b.ResponseHeadersPolicyId, undefined);
    assert.equal(result.securityHeadersPolicy, undefined);
  });

  it("rejects an empty or over-long policy at synth", () => {
    assert.throws(
      () => synth(edge({ securityHeaders: { contentSecurityPolicy: "  " } })),
      /contentSecurityPolicy must not be empty/,
    );
    assert.throws(
      () =>
        synth(
          edge({
            securityHeaders: { contentSecurityPolicy: "a".repeat(RESPONSE_HEADER_MAX_CHARS + 1) },
          }),
        ),
      /CloudFront allows 1783/,
    );
    assert.throws(
      () => synth(edge({ securityHeaders: { contentSecurityPolicy: CSP, permissionsPolicy: "" } })),
      /permissionsPolicy must not be empty/,
    );
  });

  it("carries any valid policy byte for byte, enforced or report-only", () => {
    const value = fc
      .string({ minLength: 1, maxLength: RESPONSE_HEADER_MAX_CHARS })
      .map((s) => s.replace(/[^\x21-\x7e]/g, "x"));
    fc.assert(
      fc.property(value, fc.boolean(), (csp, reportOnly) => {
        const { template } = synth(edge({ securityHeaders: { contentSecurityPolicy: csp, reportOnly } }));
        const config = policies(template)[0][1].Properties.ResponseHeadersPolicyConfig;
        const carried = reportOnly
          ? config.CustomHeadersConfig.Items.find((h: { Header: string }) => h.Header === CSP_REPORT_ONLY_HEADER)
              ?.Value
          : config.SecurityHeadersConfig.ContentSecurityPolicy.ContentSecurityPolicy;
        assert.equal(carried, csp);
      }),
      { numRuns: 25 },
    );
  });

  it("stays clean under cdk-nag", () => {
    const { nagErrors } = synthWithNag(edge({ securityHeaders: { contentSecurityPolicy: CSP } }));
    assert.deepEqual(
      nagErrors.filter((f) => /SecurityHeaders|SiteDistribution|HttpApi/.test(f.path)),
      [],
    );
  });
});
