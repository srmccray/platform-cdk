# Reference: Construct API

Every public export of `@srmccray/platform-cdk` (`src/index.ts`). Factories are **scope-attaching** (ADR-0013): they create resources directly on the scope you pass, so logical IDs are the construct IDs below plus CDK's hash, with no wrapper prefix. Every factory accepts an `ids` override bag, or an `id`, where a consumer's live IDs differ. Overrides exist only for zero-replacement migrations; new services should use the defaults.

## Core (`src/core`)

| Export | Purpose |
|---|---|
| `resolveStage(stage?)` → `{ stage, nameSuffix }` | Trimmed and lowercased; `prod`/empty → no suffix, otherwise `-<stage>`. Used for every physical name. |
| `DEFAULT_STAGE` | `"prod"` |
| `cleanSsmPrefix(prefix)` | Trims leading and trailing `/` (`/svc/prod/` → `svc/prod`). |
| `resolveLogicalIds(defaults, overrides?)`, `LogicalIdOverrides<K>` | Merge an `ids` bag over defaults. |
| `suppressNagRules(construct, [{ id, reason, appliesTo? }], applyToChildren = true)` | Writes cdk-nag `rules_to_suppress` metadata without a runtime `cdk-nag` dependency. The reason must be ASCII and at least 10 characters. `appliesTo` accepts strings or `{ regex }`. |

## OIDC (`src/oidc`)

| Export | Default logical ID | Notes |
|---|---|---|
| `createGitHubDeployRole(scope, props)` | `GitHubActionsDeployRole` | Props: `serviceName`, `githubRepo` (`owner/repo`), `stackNamePattern`, `ssmParameterPrefix`, `targets`, `stage?`, `roleName?` (default `<service>-deploy[-stage]`), `legacyWildcardScopes?`, `cdkQualifier?` (default `hnb659fds`). |
| `createGitHubPreflightRole(scope, props)` | `GitHubActionsPreflightRole` | Read-only IAM simulation and describe permissions for `platform-ci aws-preflight`. Name `<service>-preflight[-stage]`. |
| `GitHubOidcRoleStack` | stack with the two roles above | Standalone bootstrap stack (ADR-0015) for when the roles must exist before the app stack. Props: `serviceName`, `githubRepo`, `stackNamePrefix`, `ssmParameterPrefix`, `stage?`, `bucketNamePattern?` (default `<prefix lowercased>-*`), `ecrRepoPattern?` / `lambdaFunctionPattern?` (default `<service>-api*`), `distributionId?`, `cdkQualifier?`. Outputs `DeployRoleArn`, `PreflightRoleArn`. |
| `DeployTargets` | — | `{ kind: "resources", bucket, repository, fn, distributionId }` (same-stack grants) or `{ kind: "patterns", bucketNamePattern, ecrRepoPattern, lambdaFunctionPattern, distributionId? }`. |
| `buildDeployPolicyStatements`, `buildPreflightPolicyStatements`, `PolicyScope` | — | Pure statement builders used by the factories. |
| `parseGitHubRepo`, `githubOidcProviderArn`, `githubSubjectPatterns`, `githubOidcPrincipal`, `GITHUB_OIDC_HOST` | — | Trust policy `sub` patterns: `repo:<owner>/<repo>:*` and GitHub's immutable-ID form `repo:<owner>@*/<repo>@*:*` (both consumers use these). |
| `DEPLOY_ROLE_ID`, `PREFLIGHT_ROLE_ID`, `DEFAULT_CDK_QUALIFIER`, `LAMBDA_DEPLOY_ACTIONS`, `ECR_PUSH_PULL_ACTIONS` | — | Constants. |

## Domain (`src/domain`)

| Export | Default logical ID | Notes |
|---|---|---|
| `resolveCustomDomain(scope, input)` | `HostedZone`, `DomainCertificate` | `CustomDomainInput`: `domainName?`, `hostedZoneName?`, `hostedZoneId?`, `certificateArn?`, `lookupHostedZone?` (opt-in `fromLookup`). Without `domainName` nothing is created. A certificate is only created in `us-east-1`; elsewhere pass `certificateArn`. |
| `attachAliasRecords(scope, distribution, domainName?, zone?)` | `AliasARecord`, `AliasAaaaRecord` | Route 53 A and AAAA alias records. |
| `relativeRecordName(domainName, zoneName)` | — | `auth.example.com` in `example.com` → `auth`. |

## Edge routing (`src/edge-routing`)

`createEdgeRouting(scope: cdk.Stack, props)` → `{ httpApi, integration, distribution, spaRewriteFunction, apiOrigin, domainNames }`

| Prop | Default | Notes |
|---|---|---|
| `serviceName`, `stage?`, `apiName?` | — | HTTP API name `<service>-api[-stage]`. |
| `siteBucket`, `apiHandler` | required | Bucket served via OAC; Lambda (or `live` alias) behind HTTP API v2. |
| `routes` | `DEFAULT_API_ROUTES` (`ANY /api/{proxy+}`, `GET /healthz`) | `"default-integration"` makes the integration the `$default` route (identity-service). |
| `uncachedPathPatterns` | `["/api/*", "/healthz"]` | CloudFront behaviors forwarded uncached to the API origin. |
| `cachedBehaviors` | none | `{ "/path/*": { cachePolicyId, minTtl, defaultTtl, maxTtl, allowedMethods?, enableAcceptEncodingGzip?, enableAcceptEncodingBrotli? } }`, placed before the uncached behaviors. |
| `routeThrottles`, `defaultRouteThrottle` | none | `{ "POST /v1/login": { rateLimit, burstLimit } }`; stage default throttle. |
| `apiOriginDomain` | `"fn-split"` | `"execute-api"` reproduces identity-service's `<apiId>.execute-api.<region>.amazonaws.com`. |
| `configureHttpApi(httpApi, integration)` | — | Escape hatch for extra routes; add your own `AwsSolutions-APIG4` reason. |
| `ids` | `DEFAULT_EDGE_IDS`: `HttpApi`, `ApiLambdaIntegration`, `SiteDistribution`, `SpaRewriteFunction` | Plus `explicitOacId` (identity: `PortalOAC`). |
| domain props | — | As `CustomDomainInput`. |

Also exported: `SPA_REWRITE_CODE`, `parseRouteKey`, `applyRouteThrottles`, `buildCachedBehaviors`, `DEFAULT_UNCACHED_PATH_PATTERNS`.

## Serverless API (`src/serverless-api`)

| Export | Default logical ID | Notes |
|---|---|---|
| `createSiteBucket(scope, props?)` | `SiteBucket` | BLOCK_ALL, SSE-S3, `enforceSSL` (default `true`), `removalPolicy` (default `DESTROY`), and `autoDeleteObjects` (default `true`, only with `DESTROY`). |
| `createApiRepository(scope, props)` | `ApiRepository` | Name `<service>-api[-stage]`, scan on push, RETAIN, `maxImageCount` (default 10). The Lambda-service pull statement is scoped to `function:<repositoryName>*` (`lambdaFunctionNamePattern`; `false` defers it to `createContainerFunction`). |
| `allowLambdaServicePull(repository, pattern)` | — | Adds that pull statement explicitly. |
| `createContainerFunction(scope, props)` → `{ fn, liveAlias }` | `ApiFunction`, `LiveAlias` (`live`) | ARM64 `DockerImageFunction`. `code`: `{ kind: "asset", directory, exclude? }` or `{ kind: "ecr", repository, tagOrDigest? = "latest" }`. `logging`: `{ kind: "log-group" }` (default, `ApiLogGroup`, 2 weeks) or `{ kind: "retention", retention }`. `memorySize` 512, `timeout` 30 s, `reservedConcurrentExecutions?`, `retainVersions?`, `environment?`, `ssmParameterPrefix`, `ssmActions?` (default `ssm:GetParameter`, `ssm:GetParametersByPath`), `allowSesSend?`, `repository?`, `lambdaServicePullPattern?`, `ids?`. Active X-Ray tracing, no VPC. |
| `DEFAULT_DOCKER_ASSET_EXCLUDES`, `dockerAssetExcludes(...extra)` | — | Frozen default excludes; extras are prepended and de-duplicated. |
| `emitStandardOutputs(scope, props)` | outputs below | Props: `siteBucket`, `distribution`, `fn`, `repository`, `httpApi`, `domainName?`, `legacyAliases?`, `omit?`, `extra?` (collisions throw). |
| `STANDARD_OUTPUT_KEYS` | — | `SiteBucketName`, `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri`, `DomainUrl` (custom domain or CloudFront URL), `CloudFrontUrl`, `HttpApiEndpoint`. |
| `LEGACY_OUTPUT_KEYS` | — | `SiteBucketName→PortalBucketName`, `DomainUrl→CustomDomainUrl`, `HttpApiEndpoint→HttpApiUrl`. |

## Monitoring (`src/monitoring`)

`new ApiMonitoring(scope, id, props)`: child IDs `AlertsTopic`, `LambdaErrorsAlarm`, `LambdaThrottlesAlarm`, `LambdaDurationP95Alarm`, `HttpApi5xxAlarm`.

| Prop | Default | Notes |
|---|---|---|
| `serviceName`, `stage?` | — | Topic `<service>-alarms[-stage]`; alarms `<service>[-stage]-lambda-errors`, `-lambda-throttles`, `-lambda-duration-p95`, `-api-5xx`. |
| `apiFunction`, `httpApi` | required | |
| `alertEmail?` | none | Email subscription. |
| `durationThresholdMs` | 20000 | p95 over 5 minutes (`ALARM_PERIOD`). |
| `api5xxThreshold` | 5 | 5XX count per 5 minutes. |
| `enforceSSL` | `true` | `false` only to keep identity-service's live topic unchanged. |

All alarms use `TreatMissingData: notBreaching` and one evaluation period.

## Consumer output keys

| Key | movie-ranking-v2 | identity-service |
|---|---|---|
| Bucket | `SiteBucketName` | `PortalBucketName` (legacy) |
| URL | `DomainUrl`, `CloudFrontUrl` | `CustomDomainUrl` (legacy), `DistributionDomainName` (extra) |
| API | `HttpApiEndpoint` | `HttpApiUrl` (legacy) |
| Others | `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri` | the same plus `LambdaAliasName`, `DeployRoleArn`, `PreflightRoleArn` (extras) |
