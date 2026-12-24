# Reference: Naming, Outputs, and the platform-ci Deploy Contract

This page connects three places that must agree for a service to deploy: the physical names platform-cdk factories create, the CloudFormation outputs they emit, and the inputs and config platform-ci reads. `S` is the `serviceName` you pass (for example `my-service`). `X` is the stage suffix from `resolveStage(stage)`: empty for `prod` or no stage, otherwise `-<stage>` (trimmed and lowercased).

## Physical names

| Resource | Default physical name | Override | Default logical ID |
|---|---|---|---|
| ECR repository | `S-apiX` | `createApiRepository({ repositoryName })` | `ApiRepository` |
| Lambda function | `S-apiX` | `createContainerFunction({ functionName })`; keep `X` if you override | `ApiFunction` |
| Lambda alias | `live` | — | `LiveAlias` |
| Lambda log group | CDK-generated, 2-week retention (`log-group` mode); `/aws/lambda/<function>` (`retention` mode) | `logging` | `ApiLogGroup` |
| HTTP API | `S-apiX` | `createEdgeRouting({ apiName })` | `HttpApi` |
| S3 site bucket | CDK-generated: `<stack id lowercased>-sitebucket…` | — | `SiteBucket` |
| CloudFront distribution | AWS-generated id | — | `SiteDistribution` |
| SNS alarm topic | `S-alarmsX` | — | `Monitoring/AlertsTopic` |
| Alarms | `SX-lambda-errors`, `SX-lambda-throttles`, `SX-lambda-duration-p95`, `SX-api-5xx` | — | `Monitoring/*Alarm` |
| Deploy role | `S-deployX` | `roleName` | `GitHubActionsDeployRole` |
| Preflight role | `S-preflightX` | `roleName` | `GitHubActionsPreflightRole` |

Changing a physical name of an existing resource (renaming a service, adding a stage suffix to a live prod stack) replaces that resource. The bucket name follows the stack ID, which is why `GitHubOidcRoleStack` scopes S3 to `<stackNamePrefix lowercased>-*`.

## Stack outputs

`emitStandardOutputs` emits every key below unless it is listed in `omit`. `legacyAliases` renames a key for identity-service's older workflows.

| Output key | Value | Read by `reusable-deploy-serverless.yml` input (default) |
|---|---|---|
| `SiteBucketName` | Site bucket name | `bucket-output-key` (`SiteBucketName`), used for static sync |
| `DistributionId` | CloudFront distribution id | `distribution-output-key` (`DistributionId`), used for invalidation |
| `LambdaFunctionName` | Function name | `lambda-output-key` (`LambdaFunctionName`), used to publish versions and move `live` |
| `EcrRepositoryUri` | Repository URI | `ecr-uri-output-key` (`EcrRepositoryUri`), the image push target |
| `DomainUrl` | `https://<domainName>`, else the CloudFront URL | `url-output-key` (`DomainUrl`), the smoke-check base URL |
| `CloudFrontUrl` | `https://<distribution domain>` | not read (humans, canaries) |
| `HttpApiEndpoint` | HTTP API endpoint | not read (debugging; bypasses CloudFront) |

| Legacy alias | Replaces |
|---|---|
| `PortalBucketName` | `SiteBucketName` |
| `CustomDomainUrl` | `DomainUrl` |
| `HttpApiUrl` | `HttpApiEndpoint` |

`GitHubOidcRoleStack` outputs `DeployRoleArn` and `PreflightRoleArn`. They become the GitHub secrets `AWS_DEPLOY_ROLE_ARN` and `AWS_PREFLIGHT_ROLE_ARN`.

Renaming an output does not replace anything, but it breaks every workflow that reads the old key. New services use the standard keys and pass none of the `*-output-key` inputs.

## `reusable-deploy-serverless.yml` inputs that must match

| Input | Value for a service built from the defaults |
|---|---|
| `stack-name` | The app stack ID (for example `MyServiceStack`, or `MyServiceStack-dev` for a stage stack) |
| `function-name` | `S-apiX` |
| `ecr-repo-name` | `S-apiX` |
| `ssm-prefix` | The `ssmParameterPrefix` passed to `createContainerFunction`, for example `/S/prod` |
| `domain-name`, `hosted-zone-id`, `acm-certificate-arn`, `alert-email`, `ses-source-email` | Exported as `DOMAIN_NAME`, `HOSTED_ZONE_ID`, `ACM_CERTIFICATE_ARN`, `ALERT_EMAIL` and `SES_SOURCE_EMAIL` before `cdk deploy`; `bin/app.ts` must read these env vars |

The workflow runs `npx cdk deploy "<stack-name>"` in `infra-dir` (default `infra`), so the OIDC role stack is never deployed by CI.

## `[tool.platform_ci.aws]` values

`platform-ci aws-preflight` uses these values when simulating the deploy role's IAM permissions.

| Key | Value |
|---|---|
| `region` | `us-east-1` |
| `stack_prefix` | The app stack ID without the stage suffix (= `stackNamePrefix` of the role stack) |
| `ssm_prefix` | `/S/prod` |
| `function_name` | `S-api` |
| `ecr_repo_name` | `S-api` |
| `bucket_prefix` | The stack ID lowercased (for example `myservicestack`) |

movie-ranking-v2's values: `MovieRankingV2Stack`, `/movie-ranking-v2/prod`, `movie-ranking-v2-api`, `movie-ranking-v2-api`, `movierankingv2stack`.

## IAM scoping summary

| Role | Can touch |
|---|---|
| Function role | SSM `parameter/<prefix>/*` (`DEFAULT_SSM_ACTIONS`, or `ssmActions`), pull from its ECR repository, X-Ray, optional SES send |
| Deploy role | Assume the CDK bootstrap roles (`cdk-<qualifier>-*`); describe stacks `<stackNamePattern>`; read SSM `<ssmParameterPrefix>/*`; push to `S-api*` ECR; update `S-api*` functions and aliases; sync `<bucket pattern>`; invalidate the distribution |
| Preflight role | Read-only: IAM simulation on the deploy role, CloudFormation describe and template reads, the CDK lookup role |

`legacyWildcardScopes: true` widens some deploy-role resources to the pre-extraction wildcards. Only identity-service uses it.

## GitHub repository settings

| Kind | Name | Source |
|---|---|---|
| Secret | `AWS_DEPLOY_ROLE_ARN` | `DeployRoleArn` |
| Secret | `AWS_PREFLIGHT_ROLE_ARN` | `PreflightRoleArn` (optional, enables IAM simulation on PRs) |
| Variable | `DOMAIN_NAME`, `HOSTED_ZONE_ID`, `ACM_CERTIFICATE_ARN` | Custom domain only |
| Variable | `ENABLE_CDK_DEPLOY`, `ENABLE_SMOKE_CHECK` | Turn deploy stages on or off |
