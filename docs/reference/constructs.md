# Reference: Construct API

Every public export of `@srmccray/platform-cdk` (`src/index.ts`). Factories are **scope-attaching** (ADR-0013): they create resources directly on the scope you pass, so logical IDs are the construct IDs below plus CDK's hash, with no wrapper prefix. Every factory accepts an `ids` override bag, or an `id`, where a consumer's live IDs differ. Overrides exist only for zero-replacement migrations; new services should use the defaults.

Import everything from the package root: `import { createEdgeRouting } from "@srmccray/platform-cdk"`. There are no deep imports. `aws-cdk-lib` 2.279.0 and `constructs` 10.8.1 are peer dependencies.

## Package

| Export | Purpose |
|---|---|
| `PLATFORM_CDK_VERSION` | The semantic version of the checked-out source, for example `"0.1.0"`. Consumers pin by commit SHA, not this string. Use it only in logs or assertions. |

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
| `HOSTED_ZONE_ID`, `DOMAIN_CERTIFICATE_ID`, `ALIAS_A_RECORD_ID`, `ALIAS_AAAA_RECORD_ID` | — | The construct ID constants above, for test assertions. `HOSTED_ZONE_ID` is the construct ID `"HostedZone"`, not a Route 53 zone id. |

## Edge routing (`src/edge-routing`)

`createEdgeRouting(scope: cdk.Stack, props)` → `{ httpApi, integration, distribution, spaRewriteFunction, apiOrigin, domainNames, viewerGate?, securityHeadersPolicy? }`

| Prop | Default | Notes |
|---|---|---|
| `serviceName`, `stage?`, `apiName?` | — | HTTP API name `<service>-api[-stage]`. |
| `siteBucket`, `apiHandler` | required | Bucket served via OAC; Lambda (or `live` alias) behind HTTP API v2. |
| `routes` | `DEFAULT_API_ROUTES` (`ANY /api/{proxy+}`, `GET /healthz`) | `"default-integration"` makes the integration the `$default` route (identity-service). |
| `uncachedPathPatterns` | `["/api/*", "/healthz"]` | CloudFront behaviors forwarded uncached to the API origin. |
| `cachedBehaviors` | none | `{ "/path/*": { cachePolicyId, minTtl, defaultTtl, maxTtl, allowedMethods?, enableAcceptEncodingGzip?, enableAcceptEncodingBrotli? } }`, placed before the uncached behaviors. |
| `routeThrottles`, `defaultRouteThrottle` | none | `{ "POST /v1/login": { rateLimit, burstLimit } }`; stage default throttle. |
| `apiOriginDomain` | `"fn-split"` | `"execute-api"` reproduces identity-service's `<apiId>.execute-api.<region>.amazonaws.com`. |
| `viewerGate` | none | Opt-in sign-in gate (see [Viewer gate](#viewer-gate)). Unset, the template is unchanged. |
| `securityHeaders` | none | Opt-in response headers policy on every behaviour (see [Security headers](#security-headers)). Unset, the template is unchanged. |
| `configureHttpApi(httpApi, integration)` | — | Escape hatch for extra routes; add your own `AwsSolutions-APIG4` reason. |
| `ids` | `DEFAULT_EDGE_IDS`: `HttpApi`, `ApiLambdaIntegration`, `SiteDistribution`, `SpaRewriteFunction` | Plus `explicitOacId` (identity: `PortalOAC`). |
| domain props | — | As `CustomDomainInput`. |

Also exported: `SPA_REWRITE_CODE`, `parseRouteKey`, `applyRouteThrottles`, `buildCachedBehaviors`, `DEFAULT_UNCACHED_PATH_PATTERNS`.

### Viewer gate

`viewerGate: { signInPath, cookieName?, jsonPathPatterns?, keyValueStoreId?, cachedFunctionId? }` requires sign-in before CloudFront serves the site. Use it for a private site (local-weather PRD-0010).

**Where it applies:**
- **Default behaviour:** `SpaRewriteFunction` becomes one `cloudfront-js-2.0` viewer-request function that checks the session cookie and then applies the SPA rewrite. CloudFront allows one function per event type per behaviour, so the two are composed. It keeps the same logical id.
- **Each `cachedBehaviors` entry:** gets a gate-only function, `ViewerGateCachedFunction`, without the rewrite.
- **`uncachedPathPatterns` (`/api/*`, `/healthz`):** never gated. `signInPath` must fall under one of them, or every sign-in would loop; `createEdgeRouting` throws otherwise.

**The cookie.** `cookieName` (default `site_session`, from `DEFAULT_VIEWER_GATE_COOKIE`) holds a compact HS256 JWT:
- header `{"alg":"HS256","kid":"<key id>"}`
- payload `{"exp":<unix seconds>, ...}`
- signature `base64url(HMAC-SHA256(secret, "<header>.<payload>"))`, unpadded

The function looks up `secret` under `kid` in the `KeyValueStore` (`ViewerGateKeys`), compares signatures in constant time, and requires `exp` to be in the future. Runtime 2.0 has no RSA, which is why the cookie is HS256 rather than an identity-provider RS256 token.

**When the check fails:**
- A URI matching `jsonPathPatterns` answers `401`. A trailing `*` makes a pattern a prefix, otherwise it is exact (see `matchesPathPattern`).
- Any other URI answers `302` to `<signInPath>?return_to=<encoded uri and query>`.
- Both responses carry `cache-control: no-store`.

**What you get back.** `result.viewerGate` is `{ keyValueStore, function, cachedFunction? }` (`ViewerGateResult`). Seed and rotate keys as in [Seed viewer-gate keys](../how-to/bootstrap-project.md#seed-viewer-gate-keys).

**Also exported:**
- `ViewerGateProps`, `ViewerGateResult`
- `viewerGateCode` and `ViewerGateCodeOptions` (the generated source)
- `resolveViewerGate`, `createGateFunction`, `matchesPathPattern`
- `CLOUDFRONT_FUNCTION_MAX_BYTES` (10 KB)

### Security headers

`securityHeaders: { contentSecurityPolicy, reportOnly?, permissionsPolicy?, policyId? }` attaches one CloudFront `ResponseHeadersPolicy` (logical id `SecurityHeadersPolicy` by default) to the default behaviour, every cached behaviour and every uncached API behaviour (TASK-0025).

**Headers.** Every one overrides the origin's value.

| Header | Value |
|---|---|
| `Content-Security-Policy` | Your `contentSecurityPolicy`. There is no default, because only you know your origins. |
| `Content-Security-Policy-Report-Only` | The same string instead, when `reportOnly: true` (sent as a custom header). |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `Permissions-Policy` | `permissionsPolicy`, default `camera=(), microphone=(), geolocation=()` |

**Validation.** An empty value, or one over CloudFront's 1783-character header limit (`RESPONSE_HEADER_MAX_CHARS`), throws at synth.

**Rolling out a CSP.** Deploy first with `reportOnly: true` and watch the browser console, or a `securitypolicyviolation` listener in your end-to-end tests. Once nothing reports, remove `reportOnly` to enforce.

**What you get back.** `result.securityHeadersPolicy`. Also exported: `SecurityHeadersProps`, `createSecurityHeadersPolicy`, `DEFAULT_PERMISSIONS_POLICY`, `CSP_REPORT_ONLY_HEADER`, `RESPONSE_HEADER_MAX_CHARS`.

## Serverless API (`src/serverless-api`)

| Export | Default logical ID | Notes |
|---|---|---|
| `createSiteBucket(scope, props?)` | `SiteBucket` | BLOCK_ALL, SSE-S3, `enforceSSL` (default `true`), `removalPolicy` (default `DESTROY`), and `autoDeleteObjects` (default `true`, only with `DESTROY`). |
| `createApiRepository(scope, props)` | `ApiRepository` | Name `<service>-api[-stage]`, scan on push, RETAIN, `maxImageCount` (default 10). The Lambda-service pull statement is scoped to `function:<repositoryName>*` (`lambdaFunctionNamePattern`; `false` defers it to `createContainerFunction`). |
| `allowLambdaServicePull(repository, pattern)` | — | Adds that pull statement explicitly. |
| `createContainerFunction(scope, props)` → `{ fn, liveAlias }` | `ApiFunction`, `LiveAlias` (`live`) | ARM64 `DockerImageFunction`. `code`: `{ kind: "asset", directory, exclude? }` or `{ kind: "ecr", repository, tagOrDigest? = "latest" }`. `logging`: `{ kind: "log-group" }` (default, `ApiLogGroup`, 2 weeks) or `{ kind: "retention", retention }`. `memorySize` 512, `timeout` 30 s, `reservedConcurrentExecutions?`, `retainVersions?`, `environment?`, `ssmParameterPrefix`, `ssmActions?` (default `ssm:GetParameter`, `ssm:GetParametersByPath`), `allowSesSend?`, `repository?`, `lambdaServicePullPattern?`, `ids?`. Active X-Ray tracing, no VPC. |
| `DEFAULT_SSM_ACTIONS` | — | `["ssm:GetParameter", "ssm:GetParametersByPath"]`, the `createContainerFunction` default for `ssmActions`. |
| `DEFAULT_DOCKER_ASSET_EXCLUDES`, `dockerAssetExcludes(...extra)` | — | Frozen default excludes; extras are prepended and de-duplicated. |
| `createScheduledInvocation(scope, props)` → `{ schedule, role, deadLetterQueue? }` | `<Name>Schedule`, `<Name>ScheduleRole`, `<Name>ScheduleDlq` (`<Name>` is `name` in PascalCase) | EventBridge Scheduler `AWS::Scheduler::Schedule` named `<service>-<name>[-stage]`. It invokes `target` (pass `liveAlias`, never `$LATEST`, so alias promotion and rollback move the schedule) with a JSON `payload` (default `{}`). `expression`: `rate(...)`, a 6-field `cron(...)` or `at(...)`, validated at synth time. `timezone` defaults to `UTC`. `flexibleWindow?` defaults to off. `retryAttempts` defaults to 2 (0–185) and `maximumEventAge` to 1 h (60 s–24 h). `deadLetterQueue` (default `true`) creates an SSE, TLS-only SQS DLQ with 14-day retention. `enabled` defaults to `true`. The role is assumable by `scheduler.amazonaws.com` only from this account, with `lambda:InvokeFunction` on `target` and `sqs:SendMessage` on the DLQ. Opt-in: adds resources only where called. |
| `validateScheduleExpression(expression)` | — | Returns a valid `rate`/`cron`/`at` expression unchanged and throws `invalid schedule expression: "<expr>"` otherwise. In `rate`, `n >= 1` and the unit is singular only when `n = 1`. |
| `scheduleNameFor(serviceName, name, stage?)` | — | `<service>-<name>[-stage]`, sanitized to `[0-9A-Za-z-_.]` and at most 64 characters, with the stage suffix kept. |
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

## Exported types

Every type is exported for consumers that build props objects or wrap factories.

| Module | Type | Shape |
|---|---|---|
| Core | `ResolvedStage` | `{ stage, nameSuffix }` from `resolveStage`. |
| Core | `NagSuppression` | `{ id, reason, appliesTo? }` for `suppressNagRules`. |
| Core | `LogicalIdOverrides` | `Partial<Record<K, string>>`, the shape of every `ids` bag. |
| OIDC | `GitHubRoleBaseProps` | Shared role props: `serviceName`, `githubRepo`, `stackNamePattern`, `stage?`, `roleName?`, `legacyWildcardScopes?`, `cdkQualifier?`. |
| OIDC | `GitHubDeployRoleProps`, `GitHubPreflightRoleProps` | Props of the two role factories. The deploy role adds `ssmParameterPrefix` and `targets`. |
| OIDC | `GitHubOidcRoleStackProps` | Props of `GitHubOidcRoleStack` (listed above). |
| OIDC | `DeployTargets`, `ResourceDeployTargets`, `PatternDeployTargets` | The union and its `kind: "resources"` / `kind: "patterns"` members. |
| OIDC | `GitHubRepoRef`, `PolicyScope` | `{ owner, name }` from `parseGitHubRepo`; the input of the pure statement builders. |
| Domain | `CustomDomainInput`, `CustomDomainConfig` | Domain props (above); the resolved `{ certificate?, domainNames?, hostedZone? }`. |
| Edge routing | `EdgeRoutingProps`, `EdgeRoutingResult` | Props and result of `createEdgeRouting`. |
| Edge routing | `EdgeRoutingIds`, `EdgeRoutingIdKey` | The `ids` bag (plus `explicitOacId`) and its keys (`DEFAULT_EDGE_IDS`). |
| Edge routing | `HttpRouteSpec` | `{ path, methods }`, one entry of `routes`. |
| Edge routing | `ApiOriginDomainStrategy` | `"fn-split"` (default) or `"execute-api"`. |
| Edge routing | `RouteThrottle`, `RouteThrottles` | `{ rateLimit, burstLimit }`; a map keyed by route key such as `"POST /v1/login"`. |
| Edge routing | `CachedBehaviorSpec`, `CachedBehaviorSpecs` | One cached behavior; a map keyed by path pattern. |
| Edge routing | `ViewerGateProps`, `ViewerGateResult`, `ViewerGateCodeOptions` | The `viewerGate` prop, its result, and the options of `viewerGateCode`. |
| Edge routing | `SecurityHeadersProps` | The `securityHeaders` prop. |
| Serverless API | `SiteBucketProps`, `ApiRepositoryProps` | Props of `createSiteBucket` and `createApiRepository`. |
| Serverless API | `ContainerFunctionProps`, `ContainerFunctionResult` | Props of `createContainerFunction`; its result, `{ fn, liveAlias }`. |
| Serverless API | `ContainerCodeSource`, `AssetCodeSource`, `EcrCodeSource` | The `code` union: `{ kind: "asset", directory, exclude? }` or `{ kind: "ecr", repository, tagOrDigest? }`. |
| Serverless API | `FunctionLogging` | `{ kind: "log-group", retention?, id?, removalPolicy? }` (default) or `{ kind: "retention", retention }`. |
| Serverless API | `ScheduledInvocationProps`, `ScheduledInvocationResult` | Props of `createScheduledInvocation`; its result, `{ schedule, role, deadLetterQueue? }`. |
| Serverless API | `StandardOutputsProps`, `StandardOutputKey`, `LegacyAliasableKey` | Props of `emitStandardOutputs`; the union of `STANDARD_OUTPUT_KEYS`; the keys of `LEGACY_OUTPUT_KEYS`. |
| Monitoring | `ApiMonitoringProps` | Props of `ApiMonitoring` (above). |

## Consumer output keys

| Key | movie-ranking-v2 | identity-service |
|---|---|---|
| Bucket | `SiteBucketName` | `PortalBucketName` (legacy) |
| URL | `DomainUrl`, `CloudFrontUrl` | `CustomDomainUrl` (legacy), `DistributionDomainName` (extra) |
| API | `HttpApiEndpoint` | `HttpApiUrl` (legacy) |
| Others | `DistributionId`, `LambdaFunctionName`, `EcrRepositoryUri` | the same plus `LambdaAliasName`, `DeployRoleArn`, `PreflightRoleArn` (extras) |
