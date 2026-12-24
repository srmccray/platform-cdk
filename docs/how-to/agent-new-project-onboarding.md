# How-To: Agent Playbook — Add platform-cdk to a Service

For autonomous coding agents (Claude Code with `CLAUDE.md`, Antigravity/Gemini with `GEMINI.md` and `.agents/skills/`, Cursor with `.cursorrules`) and the engineers supervising them. This playbook covers the **infrastructure half** of a service. Pair it with platform-ci's [agent playbook](https://github.com/srmccray/platform-ci/blob/main/docs/how-to/agent-new-project-onboarding.md), which covers `pyproject.toml`, SpecOps scaffolding, hooks, CI and branch protection.

---

## 0. Orient yourself

| You are… | Do this |
|---|---|
| In a **new** service repository (Project #3+) | Follow this playbook top to bottom, then [bootstrap a new service](bootstrap-project.md). |
| In an **existing consumer** (`identity-service`, `movie-ranking-v2`) changing infra | Edit its `infra/lib/*-stack.ts` composition only. Keep every existing `ids` override and legacy option. Run the [verification checklist](#7-verification-checklist). |
| Bumping the platform-cdk pin in a consumer | Follow [upgrade a consumer's SHA](upgrade-platform-cdk.md). |
| Needing a factory option that does not exist | Change platform-cdk upstream ([change a construct](change-a-construct.md)). Do not fork or copy construct code. |
| In **this** repository | Read `AGENTS.md` and [contributing](../contributing.md); work through a SpecOps task. |

Read order for a new service: this page, then the [construct reference](../reference/constructs.md), then [naming and outputs](../reference/naming-and-outputs.md), then [bootstrap](bootstrap-project.md).

## 1. Choose factories (decision table)

| Need | Use | Notes |
|---|---|---|
| SPA + JSON API on one hostname (the standard archetype) | `createSiteBucket` + `createApiRepository` + `createContainerFunction` + `createEdgeRouting` | All current consumers use this. CloudFront serves S3; `/api/*` and `/healthz` go to the HTTP API. |
| A custom domain | Pass `domainName`, `hostedZoneName`, `hostedZoneId` (and optionally `certificateArn`) to `createEdgeRouting` | Without `domainName`, no ACM or Route 53 resources are created and the CloudFront domain is used. A certificate is created only in `us-east-1`. |
| API routes outside `/api/*` (for example `/v1/*`, `/oauth/*`) | `routes: "default-integration"` and your own `uncachedPathPatterns` | The integration becomes the `$default` route (identity-service). |
| Rate-limit sensitive routes | `routeThrottles` (`{ "POST /v1/login": { rateLimit, burstLimit } }`) and `defaultRouteThrottle` | Route keys must match real routes. |
| An edge-cached API path (JWKS, public config) | `cachedBehaviors` | Each spec creates its own `CachePolicy`. |
| Extra HTTP API routes | `configureHttpApi(httpApi, integration)` | Add your own `suppressNagRules` reason for `AwsSolutions-APIG4`. |
| Deploy roles that exist before the app stack (recommended for new services) | `GitHubOidcRoleStack` in the same `bin/app.ts` | You deploy it by hand once; its outputs become GitHub secrets. |
| Deploy roles inside the app stack | `createGitHubDeployRole` / `createGitHubPreflightRole` with `targets: { kind: "resources", … }` | Simpler grants, but the first deploy needs other credentials. |
| Alarms with email | `new ApiMonitoring(…, { alertEmail })` | The address needs a one-time confirmation. |
| Database migrations, SES, more SSM actions | `createContainerFunction` options `allowSesSend`, `ssmActions` | Migrations run from platform-ci (`run-migrations`). |
| A non-prod stage in the same account | `stage` on every factory (`resolveStage`) | Adds a `-<stage>` suffix to every physical name. |

Not covered (write it in the service, next to the factories): VPC resources, databases (services use Neon over HTTPS), queues, and per-service IAM beyond SSM, ECR and SES.

## 2. Install into `infra/`

```bash
cd infra
printf 'ignore-scripts=true\nsave-exact=true\npackage-lock=true\n' > .npmrc
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#<40-char-sha-from-releases.md>"
npm install --ignore-scripts aws-cdk-lib@2.279.0 constructs@10.8.1
npm install --ignore-scripts --save-dev aws-cdk@2.1151.0 typescript@5.9.3 ts-node@10.9.2 @types/node@22.20.8
```

Then add `infra` to `[tool.platform_ci.supply_chain] node_dirs` so `platform-ci supply-chain` checks the exact pins. Never use `npm install <git-url>` for the pin, because it writes `github:` shorthand that the gate rejects.

## 3. Write the stack from the template

Save this as `infra/bin/app.ts`, or split the class into `infra/lib/<service>-stack.ts`. Rename `SERVICE`, `GITHUB_REPO` and the stack IDs. `npm test` in platform-cdk type-checks and nag-synthesizes this exact block.

```ts compiled-example:agent-stack-template
import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import type { Construct } from "constructs";
import {
  ApiMonitoring,
  GitHubOidcRoleStack,
  createApiRepository,
  createContainerFunction,
  createEdgeRouting,
  createSiteBucket,
  emitStandardOutputs,
  resolveStage,
} from "@srmccray/platform-cdk";

const SERVICE = "my-service";
const GITHUB_REPO = "srmccray/my-service";
const STACK_ID = "MyServiceStack";

interface MyServiceStackProps extends cdk.StackProps {
  readonly stage: string;
  readonly domainName?: string;
  readonly hostedZoneName?: string;
  readonly hostedZoneId?: string;
  readonly certificateArn?: string;
  readonly alertEmail?: string;
  /** First deploy only: build the image from the repo-root Dockerfile (ECR is still empty). */
  readonly firstDeploy?: boolean;
}

export class MyServiceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MyServiceStackProps) {
    super(scope, id, props);
    const { stage } = props;
    const ssmParameterPrefix = `/${SERVICE}/${stage}`;

    const siteBucket = createSiteBucket(this);
    const repository = createApiRepository(this, { serviceName: SERVICE, stage });
    const { fn, liveAlias } = createContainerFunction(this, {
      serviceName: SERVICE,
      stage,
      code: props.firstDeploy
        ? { kind: "asset", directory: path.join(__dirname, "..", "..") }
        : { kind: "ecr", repository, tagOrDigest: "latest" },
      repository,
      ssmParameterPrefix,
      environment: { SSM_PARAMETER_PREFIX: `${ssmParameterPrefix}/` },
    });
    const edge = createEdgeRouting(this, {
      serviceName: SERVICE,
      stage,
      siteBucket,
      apiHandler: liveAlias,
      domainName: props.domainName,
      hostedZoneName: props.hostedZoneName,
      hostedZoneId: props.hostedZoneId,
      certificateArn: props.certificateArn,
    });
    new ApiMonitoring(this, "Monitoring", {
      serviceName: SERVICE,
      stage,
      apiFunction: fn,
      httpApi: edge.httpApi,
      alertEmail: props.alertEmail,
    });
    emitStandardOutputs(this, {
      siteBucket,
      distribution: edge.distribution,
      fn,
      repository,
      httpApi: edge.httpApi,
      domainName: props.domainName,
    });
  }
}

const app = new cdk.App();
const context = (key: string, envVar: string): string | undefined =>
  String(app.node.tryGetContext(key) ?? process.env[envVar] ?? "").trim() || undefined;
const { stage, nameSuffix } = resolveStage(context("stage", "STAGE"));
const env = { account: process.env.CDK_DEFAULT_ACCOUNT ?? "123456789012", region: "us-east-1" };

new MyServiceStack(app, `${STACK_ID}${nameSuffix}`, {
  env,
  stage,
  domainName: context("domainName", "DOMAIN_NAME"),
  hostedZoneName: context("hostedZoneName", "HOSTED_ZONE_NAME"),
  hostedZoneId: context("hostedZoneId", "HOSTED_ZONE_ID"),
  certificateArn: context("certificateArn", "ACM_CERTIFICATE_ARN"),
  alertEmail: context("alertEmail", "ALERT_EMAIL"),
  firstDeploy: context("firstDeploy", "FIRST_DEPLOY") === "true",
});

if (stage === "prod") {
  // Deployed by hand once (see bootstrap-project.md); outputs DeployRoleArn and PreflightRoleArn.
  new GitHubOidcRoleStack(app, `${STACK_ID}OidcRoles`, {
    env,
    serviceName: SERVICE,
    githubRepo: GITHUB_REPO,
    stackNamePrefix: STACK_ID,
    ssmParameterPrefix: `${SERVICE}/prod`,
  });
}
```

Why it is shaped this way:
- The env-var names (`DOMAIN_NAME`, `HOSTED_ZONE_ID`, `ACM_CERTIFICATE_ARN`, `ALERT_EMAIL`) are the ones platform-ci's `reusable-deploy-serverless.yml` exports before `cdk deploy`. Context (`-c key=value`) overrides them for local runs.
- `stackNamePrefix: STACK_ID` scopes the deploy role to `MyServiceStack*` stacks and `myservicestack-*` buckets. It must match the app stack ID.
- `firstDeploy` exists only for the first-image problem described in [bootstrap](bootstrap-project.md#4-first-deploy-seed-the-image).
- No `ids` overrides: the defaults are the contract for new services.

## 4. Wire it into the repository

1. `infra/cdk.json`: `{ "app": "npx ts-node --prefer-ts-exts bin/app.ts" }`. Add an `infra/tsconfig.json` with `strict: true`, `module: commonjs`, `target: ES2022`.
2. `infra/package.json` scripts: `"typecheck": "tsc --noEmit"`, plus a test that synthesizes the stack and asserts the standard outputs, preferably with cdk-nag `AwsSolutionsChecks`.
3. `pyproject.toml` `[tool.platform_ci.aws]` (used by `platform-ci aws-preflight`). [Naming and outputs](../reference/naming-and-outputs.md) has the exact values:
   ```toml
   [tool.platform_ci.aws]
   region = "us-east-1"
   stack_prefix = "MyServiceStack"
   ssm_prefix = "/my-service/prod"
   function_name = "my-service-api"
   ecr_repo_name = "my-service-api"
   bucket_prefix = "myservicestack"
   ```
4. `.github/workflows/deploy.yml` calls platform-ci. The output-key inputs are left at their defaults because `emitStandardOutputs` produces exactly those keys:
   ```yaml
   jobs:
     deploy:
       uses: srmccray/platform-ci/.github/workflows/reusable-deploy-serverless.yml@<PLATFORM_CI_SHA>
       with:
         stack-name: "MyServiceStack"
         ssm-prefix: "/my-service/prod"
         function-name: "my-service-api"
         ecr-repo-name: "my-service-api"
         static-dir: "web"
         domain-name: ${{ vars.DOMAIN_NAME }}
         hosted-zone-id: ${{ vars.HOSTED_ZONE_ID }}
       secrets:
         AWS_DEPLOY_ROLE_ARN: ${{ secrets.AWS_DEPLOY_ROLE_ARN }}
         AWS_PREFLIGHT_ROLE_ARN: ${{ secrets.AWS_PREFLIGHT_ROLE_ARN }}
   ```
   The caller needs `permissions: id-token: write, contents: read`. The workflow does not pass `hostedZoneName`, so set `HOSTED_ZONE_NAME` in the workflow `env` or hard-code the zone name in `bin/app.ts`.

## 5. Guardrails

| Do | Don't |
|---|---|
| Pin 40-char SHAs in `package.json`, `pyproject.toml` and workflow `uses:` | Use `#main`, tags, `^` ranges or `github:` shorthand |
| Install with `--ignore-scripts` (platform-cdk ships a built `dist/`) | Add `prepare`/`postinstall` scripts to build platform-cdk |
| Keep stack IDs and construct IDs stable once deployed | Rename stacks, factory `id`s or the `Monitoring` construct (replacements) |
| Run `npx cdk diff` + `platform-ci aws-preflight --fail-on-replacement` before every infra merge | Merge infra changes on synth alone |
| Give a written `suppressNagRules` reason for anything you add | Disable cdk-nag or write reasonless suppressions |
| Change platform-cdk upstream when a construct needs a new option | Fork, vendor, or monkey-patch construct code in the service |
| Keep secrets in SSM under `ssmParameterPrefix` | Put secrets in Lambda `environment` or `cdk.json` |

## 6. Pitfalls catalog (from the two cutovers)

| Symptom | Cause | Fix |
|---|---|---|
| `supply-chain` fails `node-pins` after installing | `npm install <git-url>` wrote `github:owner/repo#sha` | Write the pin with `npm pkg set` |
| A non-prod stage collides with prod's function name | An explicit `functionName` without the stage suffix | Omit `functionName`, or append `resolveStage(stage).nameSuffix` |
| `ENAMETOOLONG` or a recursive copy during synth | `cdk synth -o` inside the repo while the image asset directory is the repo root | Synthesize to a directory outside the repository |
| A huge image asset hash, or secrets in the image context | Asset `directory` is the repo root without excludes | `exclude: dockerAssetExcludes("web", "web/**")` on top of the defaults |
| The first deploy fails: image `…:latest` does not exist | `kind: "ecr"` while the stack's own repository is still empty | The `firstDeploy` path in [bootstrap](bootstrap-project.md#4-first-deploy-seed-the-image) |
| The deploy role cannot touch the bucket | The app stack ID does not start with `stackNamePrefix` | Keep `stackNamePrefix` equal to the app stack ID |
| Tests grep deleted `infra/lib/*.ts` source after a migration | Source-text tests assumed local constructs | Assert the synthesized template (`Template.fromStack`) instead |
| Docs-only merges redeploy | The consumer's `deploy.yml` has no `paths:` filter | Add `paths:` as movie-ranking-v2 does, or accept the no-op deploy |

## 7. Verification checklist

1. `npx tsc --noEmit` and the infra tests pass. `npx cdk synth` for `prod` and one non-prod stage both pass.
2. `uv run platform-ci supply-chain` and `uv run platform-ci invariants --all` pass.
3. For a live stack: `npx cdk diff <Stack> > diff.txt` (redact the account id), then `uv run platform-ci aws-preflight --check-diff-file diff.txt --fail-on-replacement`. Attach both to the PR.
4. After deploy: `uv run platform-ci smoke-check --base-url https://<host> [--check-db] [--check-oidc]`.
