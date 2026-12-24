import type * as cdk from "aws-cdk-lib";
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

const METHODS = new Set(Object.values(apigwv2.HttpMethod) as string[]);

/** Split `"METHOD /path"` into its parts, rejecting malformed route keys. */
export function parseRouteKey(routeKey: string): { method: apigwv2.HttpMethod; path: string } {
  const [method, path, ...rest] = routeKey.split(" ");
  if (rest.length || !METHODS.has(method) || !path?.startsWith("/")) {
    throw new Error(`Route key must be "METHOD /path", got "${routeKey}"`);
  }
  return { method: method as apigwv2.HttpMethod, path };
}

function assertLimits(label: string, t: RouteThrottle): void {
  for (const [k, v] of Object.entries(t)) {
    if (!Number.isFinite(v) || v < 0) throw new Error(`${label} ${k} must be a non-negative number`);
  }
}

/**
 * Throttle the `$default` stage: default route settings, per-route settings,
 * and an explicit route (sharing `integration`) per throttled key. The stage
 * gains a `DependsOn` for every throttled route, otherwise the first deploy
 * fails because `RouteSettings` reference route keys that do not exist yet.
 */
export function applyRouteThrottles(
  httpApi: apigwv2.HttpApi,
  integration: HttpLambdaIntegration,
  routeThrottles: RouteThrottles = {},
  defaultRouteThrottle?: RouteThrottle,
): apigwv2.HttpRoute[] {
  const keys = Object.keys(routeThrottles);
  if (!keys.length && !defaultRouteThrottle) return [];
  const routes = keys.flatMap((key) => {
    assertLimits(key, routeThrottles[key]);
    const { method, path } = parseRouteKey(key);
    return httpApi.addRoutes({ path, methods: [method], integration });
  });
  const stage = httpApi.defaultStage?.node.defaultChild as apigwv2.CfnStage | undefined;
  if (!stage) throw new Error("Route throttles require the HTTP API's $default stage");
  for (const route of routes) {
    stage.addResourceDependency(route.node.defaultChild as cdk.CfnResource);
  }
  if (defaultRouteThrottle) {
    assertLimits("defaultRouteThrottle", defaultRouteThrottle);
    stage.defaultRouteSettings = {
      throttlingRateLimit: defaultRouteThrottle.rateLimit,
      throttlingBurstLimit: defaultRouteThrottle.burstLimit,
    };
  }
  if (keys.length) {
    stage.routeSettings = Object.fromEntries(
      keys.map((key) => [
        key,
        { ThrottlingRateLimit: routeThrottles[key].rateLimit, ThrottlingBurstLimit: routeThrottles[key].burstLimit },
      ]),
    );
  }
  return routes;
}
