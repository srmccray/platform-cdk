import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import type * as s3 from "aws-cdk-lib/aws-s3";
import { type LogicalIdOverrides } from "../core";
import { type CustomDomainInput } from "../domain";
import { type CachedBehaviorSpecs } from "./cached-behaviors";
import { type SecurityHeadersProps } from "./security-headers";
import { type RouteThrottle, type RouteThrottles } from "./throttles";
import { type ViewerGateProps, type ViewerGateResult } from "./viewer-gate";
export declare const DEFAULT_EDGE_IDS: {
    readonly httpApiId: "HttpApi";
    readonly integrationId: "ApiLambdaIntegration";
    readonly distributionId: "SiteDistribution";
    readonly spaRewriteFunctionId: "SpaRewriteFunction";
};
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
export declare const DEFAULT_API_ROUTES: readonly HttpRouteSpec[];
export declare const DEFAULT_UNCACHED_PATH_PATTERNS: readonly string[];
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
/**
 * Scope-attaching factory (ADR-0013): HTTP API v2, CloudFront distribution with
 * an S3 OAC SPA origin, uncached API behaviors, and an optional custom domain,
 * all created directly on `scope` so logical IDs stay flat and stable.
 */
export declare function createEdgeRouting(scope: cdk.Stack, props: EdgeRoutingProps): EdgeRoutingResult;
