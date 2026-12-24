import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as fc from "fast-check";
import { type EdgeRoutingProps, type RouteThrottles, createEdgeRouting, parseRouteKey } from "../src";
import { assertResourcesMatch, fixtureIdsOfType, loadConsumerFixture } from "./support/parity";
import { TEST_CERT_ARN, liveAlias, siteBucket } from "./support/stacks";
import { synth } from "./support/synth";

/** identity-service's consumer-owned constant (stays in identity-service after cutover). */
const AUTH_ROUTE_THROTTLES: RouteThrottles = {
  "POST /v1/auth/login": { rateLimit: 5, burstLimit: 10 },
  "POST /v1/auth/password-reset/request": { rateLimit: 2, burstLimit: 5 },
  "POST /oauth/token": { rateLimit: 10, burstLimit: 20 },
  "GET /v1/auth/google/login": { rateLimit: 5, burstLimit: 10 },
  "GET /v1/auth/google/callback": { rateLimit: 5, burstLimit: 10 },
};

function identityEdge(extra: Partial<EdgeRoutingProps> = {}) {
  return (stack: cdk.Stack) =>
    createEdgeRouting(stack, {
      serviceName: "identity-service",
      siteBucket: siteBucket(stack, "PortalBucket"),
      apiHandler: liveAlias(stack),
      routes: "default-integration",
      apiOriginDomain: "execute-api",
      ids: { distributionId: "Distribution", integrationId: "LambdaIntegration", explicitOacId: "PortalOAC" },
      routeThrottles: AUTH_ROUTE_THROTTLES,
      defaultRouteThrottle: { rateLimit: 100, burstLimit: 200 },
      cachedBehaviors: {
        "/.well-known/*": {
          cachePolicyId: "JwksEdgeCachePolicy",
          minTtl: cdk.Duration.seconds(60),
          defaultTtl: cdk.Duration.seconds(300),
          maxTtl: cdk.Duration.seconds(3600),
        },
      },
      uncachedPathPatterns: ["/v1/*", "/oauth/*", "/healthz", "/openapi.json"],
      domainName: "auth.stephenmccray.com",
      hostedZoneName: "stephenmccray.com",
      hostedZoneId: "Z0TESTZONE",
      certificateArn: TEST_CERT_ARN,
      ...extra,
    });
}

const EDGE_TYPES = [
  "AWS::ApiGatewayV2::Api",
  "AWS::ApiGatewayV2::Stage",
  "AWS::ApiGatewayV2::Integration",
  "AWS::ApiGatewayV2::Route",
  "AWS::Lambda::Permission",
  "AWS::CloudFront::Function",
  "AWS::CloudFront::OriginAccessControl",
  "AWS::CloudFront::CachePolicy",
  "AWS::CloudFront::Distribution",
  "AWS::Route53::RecordSet",
];

describe("edge routing throttles and cached behaviors", () => {
  it("Identity-service overrides and route throttles reproduce live logical IDs", () => {
    const { template } = synth(identityEdge(), "IdentityServiceStack");
    const stage = Object.values(template.findResources("AWS::ApiGatewayV2::Stage"))[0];
    assert.deepEqual(stage.Properties.DefaultRouteSettings, { ThrottlingBurstLimit: 200, ThrottlingRateLimit: 100 });
    assert.equal(Object.keys(stage.Properties.RouteSettings).length, 5);
    assert.equal(stage.DependsOn.length, 5);
    const ids = fixtureIdsOfType("IdentityServiceStack", ...EDGE_TYPES);
    const actualIds = EDGE_TYPES.flatMap((t) => Object.keys(template.findResources(t)));
    assert.deepEqual(actualIds.sort(), [...ids].sort());
    assertResourcesMatch(template, "IdentityServiceStack", ids);
  });

  it("omitting throttles and cached behaviors leaves the TASK-0005 template unchanged", () => {
    const plain = synth(identityEdge({ routeThrottles: undefined, defaultRouteThrottle: undefined, cachedBehaviors: undefined }));
    const empty = synth(identityEdge({ routeThrottles: {}, cachedBehaviors: {} , defaultRouteThrottle: undefined}));
    assert.deepEqual(empty.template.toJSON(), plain.template.toJSON());
    plain.template.resourceCountIs("AWS::CloudFront::CachePolicy", 0);
    const stage = Object.values(plain.template.findResources("AWS::ApiGatewayV2::Stage"))[0];
    assert.equal(stage.DependsOn, undefined);
    assert.equal(stage.Properties.RouteSettings, undefined);
  });

  it("cached behaviors precede uncached API behaviors", () => {
    const { template } = synth(identityEdge());
    const dist = Object.values(template.findResources("AWS::CloudFront::Distribution"))[0];
    const order = dist.Properties.DistributionConfig.CacheBehaviors.map((b: { PathPattern: string }) => b.PathPattern);
    assert.deepEqual(order, ["/.well-known/*", "/v1/*", "/oauth/*", "/healthz", "/openapi.json"]);
    const expected = loadConsumerFixture("IdentityServiceStack").Resources.Distribution830FAC52 as {
      Properties: { DistributionConfig: { CacheBehaviors: { PathPattern: string }[] } };
    };
    assert.deepEqual(order, expected.Properties.DistributionConfig.CacheBehaviors.map((b) => b.PathPattern));
  });

  it("throttle maps round-trip into one route setting and one stage dependency per key", () => {
    const routeKey = fc
      .tuple(fc.constantFrom("GET", "POST", "PUT", "DELETE"), fc.array(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 1, maxLength: 3 }))
      .map(([m, segs]) => `${m} /${segs.join("/")}`);
    const limits = fc.record({ rateLimit: fc.integer({ min: 0, max: 1000 }), burstLimit: fc.integer({ min: 0, max: 2000 }) });
    fc.assert(
      fc.property(fc.dictionary(routeKey, limits, { minKeys: 1, maxKeys: 5 }), (throttles) => {
        const { template } = synth(identityEdge({ routeThrottles: throttles }));
        const stage = Object.values(template.findResources("AWS::ApiGatewayV2::Stage"))[0];
        assert.deepEqual(Object.keys(stage.Properties.RouteSettings).sort(), Object.keys(throttles).sort());
        assert.equal(stage.DependsOn.length, Object.keys(throttles).length);
        for (const [k, v] of Object.entries(throttles)) {
          assert.deepEqual(parseRouteKey(k).path, k.split(" ")[1]);
          assert.deepEqual(stage.Properties.RouteSettings[k], { ThrottlingRateLimit: v.rateLimit, ThrottlingBurstLimit: v.burstLimit });
        }
      }),
      { numRuns: 10 },
    );
  });

  it("rejects malformed route keys, negative limits, and inverted TTLs", () => {
    for (const bad of ["login", "FETCH /x", "GET x", "GET /a extra"]) {
      assert.throws(() => parseRouteKey(bad), /METHOD \/path/, bad);
    }
    assert.throws(() => synth(identityEdge({ routeThrottles: { "GET /x": { rateLimit: -1, burstLimit: 1 } } })), /non-negative/);
    assert.throws(
      () =>
        synth(
          identityEdge({
            cachedBehaviors: {
              "/c/*": { cachePolicyId: "C", minTtl: cdk.Duration.seconds(10), defaultTtl: cdk.Duration.seconds(5), maxTtl: cdk.Duration.seconds(20) },
            },
          }),
        ),
      /minTtl <= defaultTtl <= maxTtl/,
    );
  });
});
