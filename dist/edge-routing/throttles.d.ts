import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import type { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
export interface RouteThrottle {
    /** Steady-state requests per second. */
    readonly rateLimit: number;
    /** Maximum burst. */
    readonly burstLimit: number;
}
/** Per-route throttles keyed by HTTP API route key, e.g. `"POST /oauth/token"`. */
export type RouteThrottles = Readonly<Record<string, RouteThrottle>>;
/** Split `"METHOD /path"` into its parts, rejecting malformed route keys. */
export declare function parseRouteKey(routeKey: string): {
    method: apigwv2.HttpMethod;
    path: string;
};
/**
 * Throttle the `$default` stage: default route settings, per-route settings,
 * and an explicit route (sharing `integration`) per throttled key. The stage
 * gains a `DependsOn` for every throttled route, otherwise the first deploy
 * fails because `RouteSettings` reference route keys that do not exist yet.
 */
export declare function applyRouteThrottles(httpApi: apigwv2.HttpApi, integration: HttpLambdaIntegration, routeThrottles?: RouteThrottles, defaultRouteThrottle?: RouteThrottle): apigwv2.HttpRoute[];
