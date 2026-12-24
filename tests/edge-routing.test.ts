import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import { DEFAULT_EDGE_IDS, type EdgeRoutingProps, SPA_REWRITE_CODE, createEdgeRouting } from "../src";
import { assertResourcesMatch, fixtureIdsOfType, loadConsumerFixture } from "./support/parity";
import { TEST_CERT_ARN, liveAlias, siteBucket } from "./support/stacks";
import { logicalIdsOfType, synth } from "./support/synth";

const DOMAIN = { hostedZoneName: "stephenmccray.com", hostedZoneId: "Z0TESTZONE", certificateArn: TEST_CERT_ARN };

function movieEdge(extra: Partial<EdgeRoutingProps> = {}) {
  return (stack: cdk.Stack) =>
    createEdgeRouting(stack, {
      serviceName: "movie-ranking-v2",
      siteBucket: siteBucket(stack),
      apiHandler: liveAlias(stack),
      domainName: "movies.stephenmccray.com",
      ...DOMAIN,
      ...extra,
    });
}

const MOVIE_EDGE_TYPES = [
  "AWS::ApiGatewayV2::Api",
  "AWS::ApiGatewayV2::Stage",
  "AWS::ApiGatewayV2::Integration",
  "AWS::ApiGatewayV2::Route",
  "AWS::Lambda::Permission",
  "AWS::CloudFront::Function",
  "AWS::CloudFront::OriginAccessControl",
  "AWS::CloudFront::Distribution",
  "AWS::Route53::RecordSet",
];

describe("createEdgeRouting", () => {
  it("Default edge routing synthesizes OAC SPA rewrite and uncached API behaviors without a domain", () => {
    const { template } = synth((stack) =>
      createEdgeRouting(stack, {
        serviceName: "project-three",
        siteBucket: siteBucket(stack),
        apiHandler: liveAlias(stack),
        uncachedPathPatterns: ["/api/*", "/healthz"],
      }),
    );
    assert.deepEqual(logicalIdsOfType(template, "AWS::CloudFront::Distribution"), ["SiteDistribution3FF9535D"]);
    assert.deepEqual(logicalIdsOfType(template, "AWS::CloudFront::Function"), ["SpaRewriteFunction0C4DA631"]);
    assert.deepEqual(logicalIdsOfType(template, "AWS::ApiGatewayV2::Api"), ["HttpApiF5A9A8A7"]);
    assert.ok(logicalIdsOfType(template, "AWS::ApiGatewayV2::Integration")[0].includes("ApiLambdaIntegration"));
    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
    const dist = Object.values(template.findResources("AWS::CloudFront::Distribution"))[0];
    const behaviors = dist.Properties.DistributionConfig.CacheBehaviors;
    assert.deepEqual(behaviors.map((b: { PathPattern: string }) => b.PathPattern), ["/api/*", "/healthz"]);
    for (const b of behaviors) assert.equal(b.CachePolicyId, "4135ea2d-6df8-44a3-9df3-4b5a84be39ad");
    template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    template.resourceCountIs("AWS::Route53::RecordSet", 0);
  });

  it("Custom domain attaches ACM certificate and Route53 alias records", () => {
    const { template } = synth(movieEdge());
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: { Aliases: ["movies.stephenmccray.com"], ViewerCertificate: { AcmCertificateArn: TEST_CERT_ARN } },
    });
    template.resourcePropertiesCountIs("AWS::Route53::RecordSet", { Type: "A" }, 1);
    template.resourcePropertiesCountIs("AWS::Route53::RecordSet", { Type: "AAAA" }, 1);
    const { template: created } = synth(movieEdge({ certificateArn: undefined }));
    created.hasResourceProperties("AWS::CertificateManager::Certificate", { DomainName: "movies.stephenmccray.com", ValidationMethod: "DNS" });
  });

  it("reproduces every movie-ranking-v2 edge resource exactly", () => {
    // CloudFront origin IDs embed the stack name, so use the consumer's stack id.
    const { template } = synth(movieEdge(), "MovieRankingV2Stack");
    const ids = fixtureIdsOfType("MovieRankingV2Stack", ...MOVIE_EDGE_TYPES);
    assert.equal(ids.length, 12);
    assert.deepEqual(MOVIE_EDGE_TYPES.flatMap((t) => logicalIdsOfType(template, t)).sort(), [...ids].sort());
    assertResourcesMatch(template, "MovieRankingV2Stack", ids);
  });

  it("identity-service ids overrides and execute-api origin reproduce its API and OAC resources", () => {
    const { template } = synth(
      (stack) =>
        createEdgeRouting(stack, {
          serviceName: "identity-service",
          siteBucket: siteBucket(stack, "PortalBucket"),
          apiHandler: liveAlias(stack),
          routes: "default-integration",
          apiOriginDomain: "execute-api",
          uncachedPathPatterns: ["/v1/*", "/oauth/*", "/healthz", "/openapi.json"],
          ids: { distributionId: "Distribution", integrationId: "LambdaIntegration", explicitOacId: "PortalOAC" },
          domainName: "auth.stephenmccray.com",
          ...DOMAIN,
        }),
      "IdentityServiceStack",
    );
    assertResourcesMatch(template, "IdentityServiceStack", [
      "HttpApiF5A9A8A7",
      "HttpApiDefaultRouteLambdaIntegrationC1A64CAE",  // spec-ops: ignore-secret (CloudFormation logical ID)
      "HttpApiDefaultRouteLambdaIntegrationPermission8AC1882E",  // spec-ops: ignore-secret (CloudFormation logical ID)
      "HttpApiDefaultRoute146696CE",
      "PortalOACA0057D63",
      "SpaRewriteFunction0C4DA631",
      "AliasARecord992FC16F",
      "AliasAaaaRecord5EB60F24",
    ]);
    // The distribution additionally needs TASK-0006's /.well-known/* cached behavior; origins must already match.
    const actual = Object.values(template.findResources("AWS::CloudFront::Distribution"))[0];
    const expected = loadConsumerFixture("IdentityServiceStack").Resources.Distribution830FAC52 as {
      Properties: { DistributionConfig: { Origins: unknown } };
    };
    assert.deepEqual(actual.Properties.DistributionConfig.Origins, expected.Properties.DistributionConfig.Origins);
  });

  it("ids overrides replace exactly the overridden logical IDs", () => {
    fc.assert(
      fc.property(fc.subarray(Object.keys(DEFAULT_EDGE_IDS) as (keyof typeof DEFAULT_EDGE_IDS)[]), (keys) => {
        const ids = Object.fromEntries(keys.map((k) => [k, `Custom${k[0].toUpperCase()}${k.slice(1, -2)}`]));
        const { template } = synth(movieEdge({ ids, domainName: undefined }));
        const json = JSON.stringify(Object.keys(template.toJSON().Resources));
        for (const k of Object.keys(DEFAULT_EDGE_IDS) as (keyof typeof DEFAULT_EDGE_IDS)[]) {
          const expectedId = (ids as Record<string, string>)[k] ?? DEFAULT_EDGE_IDS[k];
          assert.ok(json.includes(`"${expectedId}`) || json.includes(`${expectedId}`), `${k} -> ${expectedId}`);
        }
      }),
      { numRuns: 10 },
    );
  });

  it("each uncached path pattern yields exactly one cache behavior and duplicates are rejected", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.stringMatching(/^\/[a-z]{1,8}(\/\*)?$/), { maxLength: 5 }), (patterns) => {
        const { template } = synth(movieEdge({ uncachedPathPatterns: patterns, domainName: undefined }));
        const dist = Object.values(template.findResources("AWS::CloudFront::Distribution"))[0];
        const got = (dist.Properties.DistributionConfig.CacheBehaviors ?? []).map((b: { PathPattern: string }) => b.PathPattern);
        assert.deepEqual(got, patterns);
      }),
      { numRuns: 10 },
    );
    assert.throws(
      () => synth(
          movieEdge({
            cachedBehaviors: {
              "/api/*": { cachePolicyId: "Dup", minTtl: cdk.Duration.seconds(0), defaultTtl: cdk.Duration.seconds(1), maxTtl: cdk.Duration.seconds(2) },
            },
          }),
        ),
      /Duplicate cache behavior/,
    );
  });

  it("SPA rewrite code is byte-identical to the consumers' function", () => {
    const fn = loadConsumerFixture("MovieRankingV2Stack").Resources.SpaRewriteFunction0C4DA631 as { Properties: { FunctionCode: string } };
    assert.equal(fn.Properties.FunctionCode, SPA_REWRITE_CODE);
  });
});
