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
exports.parseRouteKey = parseRouteKey;
exports.applyRouteThrottles = applyRouteThrottles;
const apigwv2 = __importStar(require("aws-cdk-lib/aws-apigatewayv2"));
const METHODS = new Set(Object.values(apigwv2.HttpMethod));
/** Split `"METHOD /path"` into its parts, rejecting malformed route keys. */
function parseRouteKey(routeKey) {
    const [method, path, ...rest] = routeKey.split(" ");
    if (rest.length || !METHODS.has(method) || !path?.startsWith("/")) {
        throw new Error(`Route key must be "METHOD /path", got "${routeKey}"`);
    }
    return { method: method, path };
}
function assertLimits(label, t) {
    for (const [k, v] of Object.entries(t)) {
        if (!Number.isFinite(v) || v < 0)
            throw new Error(`${label} ${k} must be a non-negative number`);
    }
}
/**
 * Throttle the `$default` stage: default route settings, per-route settings,
 * and an explicit route (sharing `integration`) per throttled key. The stage
 * gains a `DependsOn` for every throttled route, otherwise the first deploy
 * fails because `RouteSettings` reference route keys that do not exist yet.
 */
function applyRouteThrottles(httpApi, integration, routeThrottles = {}, defaultRouteThrottle) {
    const keys = Object.keys(routeThrottles);
    if (!keys.length && !defaultRouteThrottle)
        return [];
    const routes = keys.flatMap((key) => {
        assertLimits(key, routeThrottles[key]);
        const { method, path } = parseRouteKey(key);
        return httpApi.addRoutes({ path, methods: [method], integration });
    });
    const stage = httpApi.defaultStage?.node.defaultChild;
    if (!stage)
        throw new Error("Route throttles require the HTTP API's $default stage");
    for (const route of routes) {
        stage.addResourceDependency(route.node.defaultChild);
    }
    if (defaultRouteThrottle) {
        assertLimits("defaultRouteThrottle", defaultRouteThrottle);
        stage.defaultRouteSettings = {
            throttlingRateLimit: defaultRouteThrottle.rateLimit,
            throttlingBurstLimit: defaultRouteThrottle.burstLimit,
        };
    }
    if (keys.length) {
        stage.routeSettings = Object.fromEntries(keys.map((key) => [
            key,
            { ThrottlingRateLimit: routeThrottles[key].rateLimit, ThrottlingBurstLimit: routeThrottles[key].burstLimit },
        ]));
    }
    return routes;
}
