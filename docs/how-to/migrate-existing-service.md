# How-To: Migrate an Existing Service onto platform-cdk (Zero Replacements)

The goal of a cutover PR is that **`cdk diff` shows no resource replacements or deletions**. Logical IDs, physical names, and output keys must all stay the same. Only `Metadata` (cdk-nag reasons, asset paths) and Lambda version IDs may change. Cut over **movie-ranking-v2 first** (fewer overrides), then **identity-service**.

The exact consumer-equivalent code for both services is in `tests/support/consumers.ts`. It is verified resource-for-resource against each service's synthesized template (`tests/parity/*.test.ts`), so copy from there.

## 1. Baseline

```bash
cd infra
npx cdk synth --quiet -c hostedZoneId=... -c certificateArn=... > /dev/null
cp cdk.out/<Stack>.template.json /tmp/baseline.template.json
```

## 2. Swap

1. Pin the release: `npm install --save-exact "git+https://github.com/srmccray/platform-cdk.git#<sha from docs/reference/releases.md>"`, then `npm ci --ignore-scripts`. Keep `aws-cdk-lib`/`constructs` at the peer versions.
2. Replace the hand-written constructs with the factories, passing the **overrides** for your service (table below).
3. Keep the consumer-owned pieces in the consumer: route throttle values, the JWKS cache policy, the Docker build context, environment variables, and alert email.

## 3. Verify (all must pass before merge)

```bash
npx cdk synth --quiet ...                                     # same context as the baseline
diff <(jq -S '.Resources | keys' /tmp/baseline.template.json) \
     <(jq -S '.Resources | keys' cdk.out/<Stack>.template.json)   # expect: no output
npx cdk diff <Stack> 2>&1 | tee /tmp/cdk-diff.txt
uv run platform-ci aws-preflight --check-diff-file /tmp/cdk-diff.txt --fail-on-replacement
```

The only acceptable `diff` lines are `[~] Metadata`, `AWS::CDK::Metadata`, and, for image-asset functions, a new `ApiFunctionCurrentVersion…` (see the logical-ID map §5a). Record the `cdk diff` output in the cutover task (TASK-0014 and TASK-0015).

## Parity traps found during extraction

| Trap | Symptom if missed | Fix |
|---|---|---|
| **`enforceSSL` on `PortalBucket`** | identity-service's bucket policy gains a `Deny` statement: an in-place update, but not zero-diff. | Cutover: `createSiteBucket(this, { id: "PortalBucket", enforceSSL: false })`. Enable it in a **follow-up PR** (no replacement). Same for `ApiMonitoring({ enforceSSL: false })`. |
| **API origin domain** | identity's CloudFront API origin changes from `<apiId>.execute-api.<region>.amazonaws.com` to the `Fn::Split` form, which modifies the distribution. | identity: `apiOriginDomain: "execute-api"`; movie keeps the default `"fn-split"`. |
| **Log-group mode** | identity's `Custom::LogRetention` and its singleton provider are deleted and an `ApiLogGroup` is created. | identity: `logging: { kind: "retention", retention: ONE_MONTH }`; movie: `{ kind: "log-group", retention: TWO_WEEKS }`. |
| **Output renames** | platform-ci deploy workflows read the wrong keys. | identity: `legacyAliases: ["SiteBucketName", "DomainUrl", "HttpApiEndpoint"]`, `omit: ["CloudFrontUrl"]`, plus `extra` for `DistributionDomainName`, `LambdaAliasName`, `DeployRoleArn`, `PreflightRoleArn`. |
| **Construct IDs** | Different logical IDs → replacement. | identity: `ids: { distributionId: "Distribution", integrationId: "LambdaIntegration", explicitOacId: "PortalOAC" }`; `ApiMonitoring` keeps id `Monitoring`. |
| **Stack id / name** | CloudFront origin IDs embed the stack name; renaming the stack changes the distribution. | Keep the existing stack id. |
| **ECR pull-policy statement order** | movie's repository policy statements are reordered (an in-place update). | movie: `createApiRepository({ lambdaFunctionNamePattern: false })` + `createContainerFunction({ lambdaServicePullPattern: "movie-ranking-v2-api*" })`. identity: `lambdaFunctionNamePattern: "*"`. |
| **SSM actions / function name** | IAM policy or function name drift. | identity: `functionName: "identity-service-api-img"`, `ssmActions: ["ssm:GetParametersByPath", "ssm:GetParameters"]`, `allowSesSend: true`. movie: `timeout: 15s`, `retainVersions: true`. |
| **Hosted zone lookup** | Extra `fromLookup` context or changed alias records. | Leave `lookupHostedZone` off; pass `hostedZoneId` + `hostedZoneName`. |
| **Routes** | identity's `$default` route is replaced by `/api/{proxy+}`. | identity: `routes: "default-integration"`, `uncachedPathPatterns: ["/v1/*", "/oauth/*", "/healthz", "/openapi.json"]`. |

## Rollback

The cutover changes no resources, so rolling back means reverting the PR. If a deploy *did* replace something, the Lambda `live` alias and the RETAIN policies on the ECR repository and Lambda versions keep the previous image deployable; redeploy the baseline commit.
