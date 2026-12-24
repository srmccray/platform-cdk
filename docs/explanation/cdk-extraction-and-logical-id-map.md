# CDK Extraction & CloudFormation Logical-ID Migration Map

This reference documents the exact CloudFormation logical IDs, `CfnOutput` keys, and installation contract needed so `identity-service`, `movie-ranking-v2`, and Project #3 share `@srmccray/platform-cdk` with zero CloudFormation resource replacements.

---

## 1. Logical-ID & Output Parity Table

| Resource / Output | `IdentityServiceStack` (Override) | `MovieRankingV2Stack` (Override) | Project #3 Default |
|---|---|---|---|
| S3 Bucket | `PortalBucket` | `SiteBucket` | `SiteBucket` |
| CloudFront Distribution | `Distribution` | `SiteDistribution` | `SiteDistribution` |
| CloudFront OAC | Explicit `PortalOAC` | Implicit OAC | Implicit OAC |
| API Gateway Integration | `LambdaIntegration` | `ApiLambdaIntegration` | `ApiLambdaIntegration` |
| HTTP API | `HttpApi` | `HttpApi` | `HttpApi` |
| SPA Rewrite Function | `SpaRewriteFunction` | `SpaRewriteFunction` | `SpaRewriteFunction` |
| ECR Repository | `ApiRepository` | `ApiRepository` | `ApiRepository` |
| Lambda Function | `ApiFunction` | `ApiFunction` | `ApiFunction` |
| Lambda Live Alias | `LiveAlias` | `LiveAlias` | `LiveAlias` |
| Bucket Output Key | `PortalBucketName` | `SiteBucketName` | `SiteBucketName` |
| URL Output Key | `CustomDomainUrl` | `DomainUrl` | `DomainUrl` |
| API Output Key | `HttpApiUrl` | `HttpApiEndpoint` | `HttpApiEndpoint` |

---

## 1a. Source Layout (Bounded Contexts)

| Path | Exports | Consumers replace |
|---|---|---|
| `src/core/` | `resolveStage`, `cleanSsmPrefix`, `resolveLogicalIds` | Inline stage/`nameSuffix` and SSM prefix normalization |
| `src/oidc/` | `GitHubOidcRoleStack`, `createGitHubDeployRole`, `createGitHubPreflightRole` | `infra/lib/deploy-role.ts` |
| `src/domain/` | `resolveCustomDomain`, `attachAliasRecords` | `infra/lib/domain.ts` |
| `src/edge-routing/` | `createEdgeRouting`, `SPA_REWRITE_CODE` | `infra/lib/edge-routing.ts` |
| `src/serverless-api/` | Site bucket, ECR, container Lambda, standard outputs | Inline stack resources |
| `src/monitoring/` | `ApiMonitoring` | `infra/lib/monitoring.ts` |

Tests live in `tests/<context>.test.ts` (`node:test`), with Gherkin scenarios bound through `tests_bdd/` (ADR-0016).

---

## 2. Consuming `@srmccray/platform-cdk` Under `ignore-scripts=true`

Consumer `infra/package.json` pins `@srmccray/platform-cdk` by immutable 40-char commit SHA:

```json
{
  "dependencies": {
    "@srmccray/platform-cdk": "git+https://github.com/srmccray/platform-cdk.git#<40-char-sha>",
    "aws-cdk-lib": "2.279.0",
    "constructs": "10.8.1"
  }
}
```

Because `platform-cdk` commits compiled `dist/index.js` and `dist/index.d.ts` (enforced by `npm run check:dist`), `npm ci --ignore-scripts` installs and resolves TypeScript types without executing any install-time scripts.

---

## 3. Zero-Replacement Cutover Checklist

1. Capture baseline synthesized template: `npx cdk synth > /tmp/before.yaml`.
2. Switch `infra/lib/*.ts` to `@srmccray/platform-cdk` with the stack's `ids` overrides.
3. Run `npx cdk synth > /tmp/after.yaml` and diff `/tmp/before.yaml` vs `/tmp/after.yaml`.
4. Run `npx cdk diff` and `uv run platform-ci aws-preflight --check-diff-file /tmp/cdk-diff.txt --fail-on-replacement` in a standalone infra-only PR before merging.

---

## 4. Golden Consumer Fixtures

`tests/fixtures/consumers/*.template.json` are the live consumers' synthesized templates, produced by `node scripts/regen-consumer-fixtures.mjs [projectsDir]` with fixed lookup-free context (`PROVENANCE.json` records each consumer's commit SHA). The script replaces the AWS account resolved from local credentials with the placeholder `123456789012`, so real account IDs never enter the repository. Parity tests (`tests/support/parity.ts`) compare platform-cdk output to these fixtures resource-by-resource, normalizing only content-addressed asset hashes.

---

## 5. Recorded Parity Decisions

| Decision | Default (Project #3) | identity-service cutover | Rationale |
|---|---|---|---|
| Site bucket `enforceSSL` | `true` | `enforceSSL: false` in the swap PR, then a separate PR enabling it | Keeps the swap PR a zero-diff refactor; enabling SSL only adds a `Deny` statement to `PortalBucketPolicy` (in-place update, no replacement). |
| ECR Lambda pull `aws:sourceArn` | `function:<repositoryName>*` | `lambdaFunctionNamePattern: "*"` | Default is least-privilege and equals movie-ranking-v2's live value. |
| Docker asset excludes | `DEFAULT_DOCKER_ASSET_EXCLUDES` | `dockerAssetExcludes("portal", "portal/**")` | Extras are prepended so identity-service's list (and asset fingerprint inputs) stay byte-identical. |
| Hosted zone lookup | Off (`lookupHostedZone` opt-in) | Off | Neither consumer uses `fromLookup`; enabling it would add alias records. |
| CloudFront origin IDs | Embed the stack name | Keep stack IDs unchanged | Renaming a stack id changes origin IDs inside the distribution config. |

### 5a. Lambda version logical IDs

`ApiFunctionCurrentVersion<8 hex><32 hex>` embeds a hash of the function's properties, including an image-asset digest. identity-service builds its image from a local Docker context, so its version ID changes on every code change, *with or without* platform-cdk. `tests/support/normalize.ts` therefore canonicalizes only the trailing 32-hex content hash (and every reference to it). Versions are immutable and created per deploy (`AWS::Lambda::Version`), so this is never a replacement of live infrastructure; movie-ranking-v2 (ECR `latest`) reproduces its version ID exactly.

---

## 6. cdk-nag Suppression Inventory

Every factory attaches its own reasoned `cdk_nag.rules_to_suppress` metadata (metadata changes never replace resources). `tests/nag-suite.test.ts` applies `AwsSolutionsChecks` to both consumer-equivalent stacks, a defaults-only "Project #3" stack, and `GitHubOidcRoleStack`, and requires 0 unsuppressed errors.

| Rule | Where | Why it is intentional |
|---|---|---|
| `S1` | `createSiteBucket` | Server access logs exceed the idle cost target; assets are rebuilt by CI. |
| `S10` | `createSiteBucket({ enforceSSL: false })` only | Zero-diff cutover for identity-service; enable SSL in a follow-up. |
| `CFR1`, `CFR2`, `CFR3` | `createEdgeRouting` distribution | Global service, no WAF/access logs at the cost target; API throttles apply. |
| `CFR4` | `createEdgeRouting` without a custom domain only | The default CloudFront certificate is the only option. |
| `APIG1`, `APIG4` | `createEdgeRouting` HTTP API (routes created by it) | Lambda logs/traces requests; authorization is enforced by the application. Routes a consumer adds later need their own `APIG4` reason. |
| `IAM4` | `createContainerFunction` role, CDK `LogRetention` provider | `AWSLambdaBasicExecutionRole` only (scoped `appliesTo`). |
| `IAM5` | `createContainerFunction` role | `Resource::*` (X-Ray, `ecr:GetAuthorizationToken`) and prefix-scoped SSM/SES ARNs only (scoped `appliesTo`). |
| `IAM5` | `createGitHubDeployRole` / `createGitHubPreflightRole` | CDK asset/stack patterns prefixed by service name or qualifier; preflight is read-only simulation. |
| `SNS2`, `SNS3` | `ApiMonitoring` topic (`SNS3` only with `enforceSSL: false`) | Alarm payloads carry no data; a CMK exceeds the cost target. |
