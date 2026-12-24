# @srmccray/platform-cdk

Reusable AWS CDK v2 constructs for the srmccray polyrepo, extracted from `identity-service` and `movie-ranking-v2` with **zero-replacement** logical-ID parity:

| Module | Exports |
|---|---|
| OIDC | `createGitHubDeployRole`, `createGitHubPreflightRole`, `GitHubOidcRoleStack` |
| Edge routing | `createEdgeRouting` (CloudFront + private S3 OAC + SPA rewrite + HTTP API v2, throttles, cached behaviors) |
| Domain | `resolveCustomDomain`, `attachAliasRecords` (optional ACM / Route 53) |
| Serverless API | `createSiteBucket`, `createApiRepository`, `createContainerFunction` (ARM64 container Lambda + `live` alias), `emitStandardOutputs` |
| Monitoring | `ApiMonitoring` (SNS topic + 4 CloudWatch alarms) |

Docs: [construct reference](docs/reference/constructs.md) · [releases](docs/reference/releases.md) · [migrate an existing service](docs/how-to/migrate-existing-service.md) · [agent onboarding](docs/how-to/agent-new-project-onboarding.md) · [logical-ID map](docs/explanation/cdk-extraction-and-logical-id-map.md)

## Install (SHA-pinned, no lifecycle scripts)

`dist/` is committed, so nothing runs at install time. Pin the 40-character release SHA from [releases](docs/reference/releases.md), never a branch or tag:

```bash
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#<40-char-sha>"
npm install --ignore-scripts   # writes package-lock.json; CI then runs npm ci --ignore-scripts
```

Write the pin with `npm pkg set` (or edit `package.json` by hand). `npm install <git-url>` rewrites it to `github:` shorthand, which `platform-ci supply-chain` (`node-pins`) rejects: it accepts only `git+https://github.com/<owner>/<repo>#<40-hex>`.

`aws-cdk-lib` (2.279.0) and `constructs` (10.8.1) are peer dependencies; install them at exactly those versions.

## Example: a new service ("Project #3")

<!-- readme-example:start -->
```ts
import * as cdk from "aws-cdk-lib";
import type { Construct } from "constructs";
import {
  ApiMonitoring,
  createApiRepository,
  createContainerFunction,
  createEdgeRouting,
  createGitHubDeployRole,
  createGitHubPreflightRole,
  createSiteBucket,
  emitStandardOutputs,
} from "@srmccray/platform-cdk";

const SERVICE = "project-three";

export class ProjectThreeStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: cdk.StackProps) {
    super(scope, id, props);
    const ssmParameterPrefix = `/${SERVICE}/prod`;

    const siteBucket = createSiteBucket(this);
    const repository = createApiRepository(this, { serviceName: SERVICE });
    const { fn, liveAlias } = createContainerFunction(this, {
      serviceName: SERVICE,
      code: { kind: "ecr", repository, tagOrDigest: "latest" },
      ssmParameterPrefix,
      environment: { SSM_PARAMETER_PREFIX: `${ssmParameterPrefix}/` },
    });

    const edge = createEdgeRouting(this, {
      serviceName: SERVICE,
      siteBucket,
      apiHandler: liveAlias,
      // Optional custom domain:
      // domainName: "app.example.com", hostedZoneName: "example.com",
      // hostedZoneId: "Z123...", certificateArn: "arn:aws:acm:us-east-1:...",
    });

    new ApiMonitoring(this, "Monitoring", { serviceName: SERVICE, apiFunction: fn, httpApi: edge.httpApi });

    const github = { serviceName: SERVICE, githubRepo: `srmccray/${SERVICE}`, stackNamePattern: this.stackName };
    createGitHubDeployRole(this, {
      ...github,
      ssmParameterPrefix,
      targets: { kind: "resources", bucket: siteBucket, repository, fn, distributionId: edge.distribution.distributionId },
    });
    createGitHubPreflightRole(this, github);

    emitStandardOutputs(this, { siteBucket, distribution: edge.distribution, fn, repository, httpApi: edge.httpApi });
  }
}

const app = new cdk.App();
new ProjectThreeStack(app, "ProjectThreeStack", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT ?? "123456789012", region: "us-east-1" },
});
```
<!-- readme-example:end -->

The example is compiled and synthesized by `npm test` (`tests/readme.test.ts`) and installed from the recorded release SHA by `uv run pytest` (`tests_bdd/test_release_consumption.py`).

## Develop

```bash
npm ci --ignore-scripts && uv sync --locked
npm test            # typecheck + node:test CDK assertions (parity, cdk-nag, properties)
uv run pytest       # pytest-bdd scenarios bound to the TS suite + dist/CI gates
npm run check:dist  # dist/ must match src/ (commit `npm run build` output)
```

This repo is managed with SpecOps: see [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md), and [docs/explanation/ci-and-supply-chain.md](docs/explanation/ci-and-supply-chain.md).
