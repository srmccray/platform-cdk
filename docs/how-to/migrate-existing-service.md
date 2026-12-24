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

1. Pin the release: `npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#<sha from docs/reference/releases.md>"`, then `npm install --ignore-scripts`. Do not use `npm install <git-url>`: it writes `github:` shorthand, which `platform-ci supply-chain` rejects. Keep `aws-cdk-lib`/`constructs` at the peer versions.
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

## Cutover record: movie-ranking-v2 (2026-12-24)

Pinned v0.1.0 (`3884a30`) in movie-ranking-v2 PRs [#166](https://github.com/srmccray/movie-ranking-v2/pull/166) (refine), [#167](https://github.com/srmccray/movie-ranking-v2/pull/167) (swap), [#168](https://github.com/srmccray/movie-ranking-v2/pull/168) (monitoring) and [#169](https://github.com/srmccray/movie-ranking-v2/pull/169) (close). These are movie TASK-0111/0112 under its ADR-0028.

- **Swap (#167):**
  - Before/after synth was identical apart from `Metadata`, for `prod` and `stage=staging`. `MovieRankingV2Stack` has 25 resources and `MovieRankingOidcRoleStack` has 4.
  - The live `cdk diff MovieRankingV2Stack` reported *no differences*. `aws-preflight --fail-on-replacement` passed locally and in the PR's `pr-aws-preflight` job.
  - The deploy produced only `UPDATE_COMPLETE` events, from metadata-only updates, with no creates or deletes. The `live` alias did not move. `smoke-check --check-db` passed.
  - The factory overrides needed were exactly those in `tests/support/consumers.ts`, plus `stage` and the optional domain context passed through.
- **Monitoring (#168):** the live diff contained only `[+]` lines: the topic, the topic policy, and 4 alarms. After deploy, three alarms were `OK` and `api-5xx` was `INSUFFICIENT_DATA`. No subscription was created, because `alertEmail` was unset.
- **Lessons:**
  - Use `npm pkg set` for the pin (see step 1).
  - `npm ci` fetches the GitHub tarball over HTTPS, even though the lockfile records `git+ssh` as `resolved`. No CI credentials are needed.
  - `cdk diff` may show IAM drift on a manually deployed `*OidcRoleStack`, here from movie TASK-0088 never being deployed. Diff unmodified `main` too, to tell pre-existing drift from cutover changes.

## Cutover record: identity-service (2026-12-24)

Pinned v0.1.0 (`3884a30`) in identity-service PRs [#47](https://github.com/srmccray/identity-service/pull/47) (refine), [#48](https://github.com/srmccray/identity-service/pull/48) (swap) and [#49](https://github.com/srmccray/identity-service/pull/49) (close). These are identity TASK-0078 under its ADR-0024. identity already ran `ApiMonitoring`, so the swap was the whole cutover.

- **Synth:** before/after was identical apart from `Metadata` for `prod` (46 resources, **including the Docker image asset hash**), `stage=staging` (43), and with `alertEmail`, `sesSourceEmail`, `certificateArn` and `reservedConcurrentExecutions` all set.
- **Live diff and deploy:** `cdk diff IdentityServiceStack` reported *no differences*, and `aws-preflight --fail-on-replacement` passed locally and in CI. The deploy produced 30 metadata-only `UPDATE_COMPLETE` events, with no creates or deletes. `smoke-check --check-db --check-oidc` passed: OIDC discovery, JWKS, `/healthz` and the portal.
- **Lessons:**
  - **An explicit `functionName` is not stage-suffixed.** identity passes `` `identity-service-api-img${resolveStage(stage).nameSuffix}` `` itself. Without the suffix, a non-prod stage would collide with prod's function name. The prod-only parity fixture cannot catch this, so compare a non-prod synth too.
  - **Synth output must live outside the repository when the image asset is the repo root.** Otherwise CDK stages the output into itself and fails with `ENAMETOOLONG`.
  - **Tests that grep the deleted `infra/lib/*.ts` sources must move to template assertions,** or to the stack composition where the suite runs before `npm ci`.
  - **identity's `deploy.yml` runs on every push to `main`,** so docs-only refine and close merges redeploy unchanged code.

## Rollback

The cutover changes no resources, so rolling back means reverting the PR. If a deploy *did* replace something, the Lambda `live` alias and the RETAIN policies on the ECR repository and Lambda versions keep the previous image deployable; redeploy the baseline commit.
