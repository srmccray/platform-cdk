/**
 * Consumer-equivalent stacks built only from public platform-cdk exports.
 * These are the shapes movie-ranking-v2 and identity-service adopt at cutover.
 */
import { join } from "node:path";
import * as cdk from "aws-cdk-lib";
import * as logs from "aws-cdk-lib/aws-logs";
import {
  ApiMonitoring,
  type RouteThrottles,
  createApiRepository,
  createContainerFunction,
  createEdgeRouting,
  createGitHubDeployRole,
  createGitHubPreflightRole,
  createSiteBucket,
  dockerAssetExcludes,
  emitStandardOutputs,
} from "../../src";
import { TEST_ENV } from "./synth";

export const FIXTURE_CERT_ARN = "arn:aws:acm:us-east-1:123456789012:certificate/test";
const ZONE = { hostedZoneName: "stephenmccray.com", hostedZoneId: "Z0TESTZONE", certificateArn: FIXTURE_CERT_ARN };

export function buildMovieRankingV2Stack(app = new cdk.App()): cdk.Stack {
  const stack = new cdk.Stack(app, "MovieRankingV2Stack", { env: TEST_ENV });
  const siteBucket = createSiteBucket(stack);
  const repository = createApiRepository(stack, { serviceName: "movie-ranking-v2", lambdaFunctionNamePattern: false });
  const { fn, liveAlias } = createContainerFunction(stack, {
    serviceName: "movie-ranking-v2",
    code: { kind: "ecr", repository, tagOrDigest: "latest" },
    logging: { kind: "log-group", retention: logs.RetentionDays.TWO_WEEKS },
    timeout: cdk.Duration.seconds(15),
    retainVersions: true,
    environment: { APP_ENV: "production", SSM_PARAMETER_PREFIX: "/movie-ranking-v2/prod/" },
    ssmParameterPrefix: "/movie-ranking-v2/prod/",
    lambdaServicePullPattern: "movie-ranking-v2-api*",
  });
  const edge = createEdgeRouting(stack, {
    serviceName: "movie-ranking-v2",
    siteBucket,
    apiHandler: liveAlias,
    domainName: "movies.stephenmccray.com",
    ...ZONE,
  });
  emitStandardOutputs(stack, {
    siteBucket,
    distribution: edge.distribution,
    fn,
    repository,
    httpApi: edge.httpApi,
    domainName: "movies.stephenmccray.com",
  });
  return stack;
}

/** identity-service's consumer-owned throttles (stay in identity-service). */
export const AUTH_ROUTE_THROTTLES: RouteThrottles = {
  "POST /v1/auth/login": { rateLimit: 5, burstLimit: 10 },
  "POST /v1/auth/password-reset/request": { rateLimit: 2, burstLimit: 5 },
  "POST /oauth/token": { rateLimit: 10, burstLimit: 20 },
  "GET /v1/auth/google/login": { rateLimit: 5, burstLimit: 10 },
  "GET /v1/auth/google/callback": { rateLimit: 5, burstLimit: 10 },
};

export interface IdentityExtras {
  /** Hook for constructs later tasks add (e.g. monitoring). */
  readonly extend?: (stack: cdk.Stack, parts: { fn: cdk.aws_lambda.IFunction; httpApi: cdk.aws_apigatewayv2.HttpApi }) => void;
}

export function buildIdentityServiceStack(app = new cdk.App(), extras: IdentityExtras = {}): cdk.Stack {
  const stack = new cdk.Stack(app, "IdentityServiceStack", { env: TEST_ENV });
  const domainName = "auth.stephenmccray.com";
  const ssmParameterPrefix = "/identity-service/prod/";
  const siteBucket = createSiteBucket(stack, { id: "PortalBucket", enforceSSL: false });
  const repository = createApiRepository(stack, { serviceName: "identity-service", lambdaFunctionNamePattern: "*" });
  const { fn, liveAlias } = createContainerFunction(stack, {
    serviceName: "identity-service",
    functionName: "identity-service-api-img",
    code: { kind: "asset", directory: join(__dirname, "..", "fixtures", "docker-app"), exclude: dockerAssetExcludes("portal", "portal/**") },
    repository,
    logging: { kind: "retention", retention: logs.RetentionDays.ONE_MONTH },
    environment: {
      SSM_PARAMETER_PREFIX: ssmParameterPrefix,
      USE_NULL_POOL: "true",
      COOKIE_SECURE: "true",
      ISSUER: `https://${domainName}`,
      CORS_ORIGINS: JSON.stringify(["https://movies.stephenmccray.com", "https://auth.stephenmccray.com"]),
    },
    ssmParameterPrefix,
    ssmActions: ["ssm:GetParametersByPath", "ssm:GetParameters"],
    allowSesSend: true,
  });
  const edge = createEdgeRouting(stack, {
    serviceName: "identity-service",
    siteBucket,
    apiHandler: liveAlias,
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
    domainName,
    ...ZONE,
  });
  const roleCommon = {
    serviceName: "identity-service",
    githubRepo: "srmccray/identity-service",
    stage: "prod",
    stackNamePattern: stack.stackName,
    legacyWildcardScopes: true,
  };
  const deployRole = createGitHubDeployRole(stack, {
    ...roleCommon,
    ssmParameterPrefix,
    targets: { kind: "resources", bucket: siteBucket, repository, fn, distributionId: edge.distribution.distributionId },
  });
  const preflightRole = createGitHubPreflightRole(stack, roleCommon);
  new ApiMonitoring(stack, "Monitoring", {
    serviceName: "identity-service",
    stage: "prod",
    apiFunction: fn,
    httpApi: edge.httpApi,
    alertEmail: "ops@example.com",
    enforceSSL: false,
  });
  extras.extend?.(stack, { fn, httpApi: edge.httpApi });
  emitStandardOutputs(stack, {
    siteBucket,
    distribution: edge.distribution,
    fn,
    repository,
    httpApi: edge.httpApi,
    domainName,
    legacyAliases: ["SiteBucketName", "DomainUrl", "HttpApiEndpoint"],
    omit: ["CloudFrontUrl"],
    extra: {
      DistributionDomainName: edge.distribution.distributionDomainName,
      LambdaAliasName: liveAlias.aliasName,
      DeployRoleArn: deployRole.roleArn,
      PreflightRoleArn: preflightRole.roleArn,
    },
  });
  return stack;
}
