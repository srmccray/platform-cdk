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
exports.DEFAULT_UNCACHED_PATH_PATTERNS = exports.DEFAULT_API_ROUTES = exports.DEFAULT_EDGE_IDS = void 0;
exports.createEdgeRouting = createEdgeRouting;
const cdk = __importStar(require("aws-cdk-lib"));
const apigwv2 = __importStar(require("aws-cdk-lib/aws-apigatewayv2"));
const aws_apigatewayv2_integrations_1 = require("aws-cdk-lib/aws-apigatewayv2-integrations");
const cloudfront = __importStar(require("aws-cdk-lib/aws-cloudfront"));
const origins = __importStar(require("aws-cdk-lib/aws-cloudfront-origins"));
const core_1 = require("../core");
const domain_1 = require("../domain");
const cached_behaviors_1 = require("./cached-behaviors");
const security_headers_1 = require("./security-headers");
const spa_1 = require("./spa");
const throttles_1 = require("./throttles");
const viewer_gate_1 = require("./viewer-gate");
exports.DEFAULT_EDGE_IDS = {
    httpApiId: "HttpApi",
    integrationId: "ApiLambdaIntegration",
    distributionId: "SiteDistribution",
    spaRewriteFunctionId: "SpaRewriteFunction",
};
/** Default API routes (movie-ranking-v2 / Project #3). */
exports.DEFAULT_API_ROUTES = [
    { path: "/api/{proxy+}", methods: [apigwv2.HttpMethod.ANY] },
    { path: "/healthz", methods: [apigwv2.HttpMethod.GET] },
];
exports.DEFAULT_UNCACHED_PATH_PATTERNS = ["/api/*", "/healthz"];
function apiOriginFor(scope, httpApi, strategy) {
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
function createEdgeRouting(scope, props) {
    const ids = (0, core_1.resolveLogicalIds)(exports.DEFAULT_EDGE_IDS, props.ids);
    const { nameSuffix } = (0, core_1.resolveStage)(props.stage);
    const integration = new aws_apigatewayv2_integrations_1.HttpLambdaIntegration(ids.integrationId, props.apiHandler);
    const routes = props.routes ?? exports.DEFAULT_API_ROUTES;
    const httpApi = new apigwv2.HttpApi(scope, ids.httpApiId, {
        apiName: props.apiName ?? `${props.serviceName}-api${nameSuffix}`,
        ...(routes === "default-integration" ? { defaultIntegration: integration } : {}),
    });
    if (routes !== "default-integration") {
        for (const route of routes) {
            httpApi.addRoutes({ path: route.path, methods: [...route.methods], integration });
        }
    }
    (0, throttles_1.applyRouteThrottles)(httpApi, integration, props.routeThrottles, props.defaultRouteThrottle);
    props.configureHttpApi?.(httpApi, integration);
    const siteOrigin = props.ids?.explicitOacId
        ? origins.S3BucketOrigin.withOriginAccessControl(props.siteBucket, {
            originAccessControl: new cloudfront.S3OriginAccessControl(scope, props.ids.explicitOacId, {
                signing: cloudfront.Signing.SIGV4_ALWAYS,
            }),
        })
        : origins.S3BucketOrigin.withOriginAccessControl(props.siteBucket);
    const apiOrigin = apiOriginFor(scope, httpApi, props.apiOriginDomain ?? "fn-split");
    const uncachedPatterns = props.uncachedPathPatterns ?? exports.DEFAULT_UNCACHED_PATH_PATTERNS;
    const gate = props.viewerGate ? (0, viewer_gate_1.resolveViewerGate)(props.viewerGate, uncachedPatterns) : undefined;
    const keyValueStore = gate
        ? new cloudfront.KeyValueStore(scope, props.viewerGate?.keyValueStoreId ?? "ViewerGateKeys")
        : undefined;
    const spaRewriteFunction = gate && keyValueStore
        ? (0, viewer_gate_1.createGateFunction)(scope, ids.spaRewriteFunctionId, keyValueStore, { ...gate, rewrite: true })
        : new cloudfront.Function(scope, ids.spaRewriteFunctionId, {
            code: cloudfront.FunctionCode.fromInline(spa_1.SPA_REWRITE_CODE),
        });
    const securityHeadersPolicy = props.securityHeaders
        ? (0, security_headers_1.createSecurityHeadersPolicy)(scope, props.securityHeaders)
        : undefined;
    const withHeaders = (b) => securityHeadersPolicy ? { ...b, responseHeadersPolicy: securityHeadersPolicy } : b;
    const uncached = {
        origin: apiOrigin,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    };
    const cachedBehaviors = (0, cached_behaviors_1.buildCachedBehaviors)(scope, apiOrigin, props.cachedBehaviors);
    const cachedFunction = gate && keyValueStore && Object.keys(cachedBehaviors).length > 0
        ? (0, viewer_gate_1.createGateFunction)(scope, props.viewerGate?.cachedFunctionId ?? "ViewerGateCachedFunction", keyValueStore, { ...gate, rewrite: false })
        : undefined;
    const additionalBehaviors = {};
    for (const [pattern, behavior] of Object.entries(cachedBehaviors)) {
        additionalBehaviors[pattern] = withHeaders(cachedFunction
            ? {
                ...behavior,
                functionAssociations: [
                    { function: cachedFunction, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
                ],
            }
            : behavior);
    }
    for (const pattern of uncachedPatterns) {
        if (pattern in additionalBehaviors)
            throw new Error(`Duplicate cache behavior path pattern: ${pattern}`);
        additionalBehaviors[pattern] = withHeaders(uncached);
    }
    const domain = (0, domain_1.resolveCustomDomain)(scope, props);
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
    (0, domain_1.attachAliasRecords)(scope, distribution, props.domainName, domain.hostedZone);
    (0, core_1.suppressNagRules)(distribution, [
        { id: "AwsSolutions-CFR1", reason: "Services are global by design; no geo restriction is required." },
        { id: "AwsSolutions-CFR2", reason: "WAF exceeds the idle cost target; the HTTP API applies stage and per-route throttles." },
        { id: "AwsSolutions-CFR3", reason: "CloudFront access logs exceed the idle cost target; Lambda logs and X-Ray cover API requests." },
        ...(domain.certificate
            ? []
            : [{ id: "AwsSolutions-CFR4", reason: "No custom domain: the default CloudFront certificate is the only option and enforces TLS 1.2 for viewers." }]),
    ]);
    // Covers routes created here; routes a consumer adds later need their own APIG4 justification.
    (0, core_1.suppressNagRules)(httpApi, [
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
