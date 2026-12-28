import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import type * as s3 from "aws-cdk-lib/aws-s3";
import { type LogicalIdOverrides, resolveLogicalIds, resolveStage, suppressNagRules } from "../core";
import { type CustomDomainInput, attachAliasRecords, resolveCustomDomain } from "../domain";
import { type CachedBehaviorSpecs, buildCachedBehaviors } from "./cached-behaviors";
import { type SecurityHeadersProps, createSecurityHeadersPolicy } from "./security-headers";
import { SPA_REWRITE_CODE } from "./spa";
import { type RouteThrottle, type RouteThrottles, applyRouteThrottles } from "./throttles";
import { type ViewerGateProps, type ViewerGateResult, createGateFunction, resolveViewerGate } from "./viewer-gate";

export const DEFAULT_EDGE_IDS = {
  httpApiId: "HttpApi",
  integrationId: "ApiLambdaIntegration",
  distributionId: "SiteDistribution",
  spaRewriteFunctionId: "SpaRewriteFunction",
} as const;

export type EdgeRoutingIdKey = keyof typeof DEFAULT_EDGE_IDS;

export interface EdgeRoutingIds extends LogicalIdOverrides<EdgeRoutingIdKey> {
  /** Create an explicit `S3OriginAccessControl` with this ID (identity: `PortalOAC`). */
  readonly explicitOacId?: string;
}

export interface HttpRouteSpec {
  readonly path: string;
  readonly methods: apigwv2.HttpMethod[];
}

/** Default API routes (movie-ranking-v2 / Project #3). */
export const DEFAULT_API_ROUTES: readonly HttpRouteSpec[] = [
  { path: "/api/{proxy+}", methods: [apigwv2.HttpMethod.ANY] },
  { path: "/healthz", methods: [apigwv2.HttpMethod.GET] },
];
export const DEFAULT_UNCACHED_PATH_PATTERNS: readonly string[] = ["/api/*", "/healthz"];

/**
 * How CloudFront addresses the HTTP API origin:
 * - `fn-split`: `Fn.select(2, Fn.split("/", apiEndpoint))`, HTTPS-only (default).
 * - `execute-api`: `<apiId>.execute-api.<region>.amazonaws.com` (identity-service).
 */
export type ApiOriginDomainStrategy = "fn-split" | "execute-api";

export interface EdgeRoutingProps extends CustomDomainInput {
  /** Service slug; HTTP API name defaults to `<serviceName>-api[-stage]`. */
  readonly serviceName: string;
  readonly stage?: string;
  readonly apiName?: string;
  readonly siteBucket: s3.IBucket;
  /** Usually the `live` alias; integrations invoke it. */
  readonly apiHandler: lambda.IFunction;
  /** `"default-integration"` sends every route to the handler (`$default`). */
  readonly routes?: "default-integration" | readonly HttpRouteSpec[];
  /** Paths CloudFront forwards to the API uncached. */
  readonly uncachedPathPatterns?: readonly string[];
  readonly apiOriginDomain?: ApiOriginDomainStrategy;
  readonly ids?: EdgeRoutingIds;
  /**
   * Cached API behaviors (each with its own cache policy), placed **before**
   * uncached API behaviors because CloudFront evaluates behaviors in order.
   */
  readonly cachedBehaviors?: CachedBehaviorSpecs;
  /** Per-route `$default` stage throttles; adds an explicit route per key. */
  readonly routeThrottles?: RouteThrottles;
  /** `$default` stage default route throttle (identity: 100 rps / 200 burst). */
  readonly defaultRouteThrottle?: RouteThrottle;
  /**
   * Opt-in sign-in gate (TASK-0023): the default and cached behaviors require a
   * valid HS256 site cookie; uncached API paths stay open. Unset, nothing changes.
   */
  readonly viewerGate?: ViewerGateProps;
  /**
   * Opt-in security response headers (TASK-0025): one ResponseHeadersPolicy on every
   * behaviour with the consumer's CSP (enforced or report-only). Unset, nothing changes.
   */
  readonly securityHeaders?: SecurityHeadersProps;
  /** Hook to customize the HTTP API (e.g. throttling) after routes exist. */
  readonly configureHttpApi?: (httpApi: apigwv2.HttpApi, integration: HttpLambdaIntegration) => void;
}

export interface EdgeRoutingResult {
  readonly httpApi: apigwv2.HttpApi;
  readonly integration: HttpLambdaIntegration;
  readonly distribution: cloudfront.Distribution;
  readonly spaRewriteFunction: cloudfront.Function;
  readonly apiOrigin: cloudfront.IOrigin;
  readonly domainNames?: string[];
  /** Present when `viewerGate` is set; `spaRewriteFunction` is then the composed gate. */
  readonly viewerGate?: ViewerGateResult;
  /** Present when `securityHeaders` is set; attached to every behaviour. */
  readonly securityHeadersPolicy?: cloudfront.ResponseHeadersPolicy;
}

function apiOriginFor(scope: cdk.Stack, httpApi: apigwv2.HttpApi, strategy: ApiOriginDomainStrategy): cloudfront.IOrigin {
  if (strategy === "execute-api") {
    return new origins.HttpOrigin(`${httpApi.httpApiId}.execute-api.${scope.region}.amazonaws.com`);
  }
  return new origins.HttpOrigin(cdk.Fn.select(2, cdk.Fn.split("/", httpApi.apiEndpoint)), {
    protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
  });
}

/**
 * Scope-attaching factory (ADR-0013): HTTP API v2, CloudFront distribution with
 * an S3 OAC SPA origin, uncached API behaviors, and an optional custom domain,
 * all created directly on `scope` so logical IDs stay flat and stable.
 */
export function createEdgeRouting(scope: cdk.Stack, props: EdgeRoutingProps): EdgeRoutingResult {
  const ids = resolveLogicalIds<EdgeRoutingIdKey>(DEFAULT_EDGE_IDS, props.ids);
  const { nameSuffix } = resolveStage(props.stage);
  const integration = new HttpLambdaIntegration(ids.integrationId, props.apiHandler);
  const routes = props.routes ?? DEFAULT_API_ROUTES;
  const httpApi = new apigwv2.HttpApi(scope, ids.httpApiId, {
    apiName: props.apiName ?? `${props.serviceName}-api${nameSuffix}`,
    ...(routes === "default-integration" ? { defaultIntegration: integration } : {}),
  });
  if (routes !== "default-integration") {
    for (const route of routes) {
      httpApi.addRoutes({ path: route.path, methods: [...route.methods], integration });
    }
  }
  applyRouteThrottles(httpApi, integration, props.routeThrottles, props.defaultRouteThrottle);
  props.configureHttpApi?.(httpApi, integration);

  const siteOrigin = props.ids?.explicitOacId
    ? origins.S3BucketOrigin.withOriginAccessControl(props.siteBucket, {
        originAccessControl: new cloudfront.S3OriginAccessControl(scope, props.ids.explicitOacId, {
          signing: cloudfront.Signing.SIGV4_ALWAYS,
        }),
      })
    : origins.S3BucketOrigin.withOriginAccessControl(props.siteBucket);
  const apiOrigin = apiOriginFor(scope, httpApi, props.apiOriginDomain ?? "fn-split");
  const uncachedPatterns = props.uncachedPathPatterns ?? DEFAULT_UNCACHED_PATH_PATTERNS;
  const gate = props.viewerGate ? resolveViewerGate(props.viewerGate, uncachedPatterns) : undefined;
  const keyValueStore = gate
    ? new cloudfront.KeyValueStore(scope, props.viewerGate?.keyValueStoreId ?? "ViewerGateKeys")
    : undefined;
  const spaRewriteFunction =
    gate && keyValueStore
      ? createGateFunction(scope, ids.spaRewriteFunctionId, keyValueStore, { ...gate, rewrite: true })
      : new cloudfront.Function(scope, ids.spaRewriteFunctionId, {
          code: cloudfront.FunctionCode.fromInline(SPA_REWRITE_CODE),
        });

  const securityHeadersPolicy = props.securityHeaders
    ? createSecurityHeadersPolicy(scope, props.securityHeaders)
    : undefined;
  const withHeaders = (b: cloudfront.BehaviorOptions): cloudfront.BehaviorOptions =>
    securityHeadersPolicy ? { ...b, responseHeadersPolicy: securityHeadersPolicy } : b;

  const uncached: cloudfront.BehaviorOptions = {
    origin: apiOrigin,
    allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
    originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
  };
  const cachedBehaviors = buildCachedBehaviors(scope, apiOrigin, props.cachedBehaviors);
  const cachedFunction =
    gate && keyValueStore && Object.keys(cachedBehaviors).length > 0
      ? createGateFunction(
          scope,
          props.viewerGate?.cachedFunctionId ?? "ViewerGateCachedFunction",
          keyValueStore,
          { ...gate, rewrite: false },
        )
      : undefined;
  const additionalBehaviors: Record<string, cloudfront.BehaviorOptions> = {};
  for (const [pattern, behavior] of Object.entries(cachedBehaviors)) {
    additionalBehaviors[pattern] = withHeaders(
      cachedFunction
        ? {
            ...behavior,
            functionAssociations: [
              { function: cachedFunction, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
            ],
          }
        : behavior,
    );
  }
  for (const pattern of uncachedPatterns) {
    if (pattern in additionalBehaviors) throw new Error(`Duplicate cache behavior path pattern: ${pattern}`);
    additionalBehaviors[pattern] = withHeaders(uncached);
  }

  const domain = resolveCustomDomain(scope, props);
  const distribution = new cloudfront.Distribution(scope, ids.distributionId, {
    defaultRootObject: "index.html",
    domainNames: domain.domainNames,
    certificate: domain.certificate,
    defaultBehavior: withHeaders({
      origin: siteOrigin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      functionAssociations: [
        { function: spaRewriteFunction, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
      ],
    }),
    additionalBehaviors,
  });
  attachAliasRecords(scope, distribution, props.domainName, domain.hostedZone);
  suppressNagRules(distribution, [
    { id: "AwsSolutions-CFR1", reason: "Services are global by design; no geo restriction is required." },
    { id: "AwsSolutions-CFR2", reason: "WAF exceeds the idle cost target; the HTTP API applies stage and per-route throttles." },
    { id: "AwsSolutions-CFR3", reason: "CloudFront access logs exceed the idle cost target; Lambda logs and X-Ray cover API requests." },
    ...(domain.certificate
      ? []
      : [{ id: "AwsSolutions-CFR4", reason: "No custom domain: the default CloudFront certificate is the only option and enforces TLS 1.2 for viewers." }]),
  ]);
  // Covers routes created here; routes a consumer adds later need their own APIG4 justification.
  suppressNagRules(httpApi, [
    { id: "AwsSolutions-APIG1", reason: "HTTP API access logs exceed the idle cost target; the Lambda logs and traces every request." },
    { id: "AwsSolutions-APIG4", reason: "Authorization is enforced by the application (sessions, OAuth tokens); health and public routes are unauthenticated by design." },
  ]);

  return {
    httpApi,
    integration,
    distribution,
    spaRewriteFunction,
    apiOrigin,
    domainNames: domain.domainNames,
    ...(keyValueStore
      ? { viewerGate: { keyValueStore, function: spaRewriteFunction, cachedFunction } }
      : {}),
    ...(securityHeadersPolicy ? { securityHeadersPolicy } : {}),
  };
}
