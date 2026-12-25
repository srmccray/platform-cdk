# @srmccray/platform-cdk

**Shared AWS CDK v2 constructs for serverless services in the `srmccray` polyrepo: CloudFront + private S3 SPA hosting, an HTTP API in front of an ARM64 container Lambda, ECR, GitHub OIDC deploy roles, and CloudWatch alarms.** It was extracted from `identity-service` and `movie-ranking-v2`, and both now run on it. Consumers pin a 40-character commit SHA.

Live documentation: **[https://srmccray.github.io/platform-cdk/](https://srmccray.github.io/platform-cdk/)**

> **For AI coding agents:** you are probably working in a *consumer* repository, adding or changing a service's `infra/`. Start with the [agent playbook](docs/how-to/agent-new-project-onboarding.md) and the [construct reference](docs/reference/constructs.md). Change this repository only when a construct needs a new option ([change a construct](docs/how-to/change-a-construct.md)), and never copy construct code into a service.

---

## Where platform-cdk sits in the polyrepo

```mermaid
flowchart TD
    CDK["srmccray/platform-cdk (#40-char-sha)"]
    CI["srmccray/platform-ci (@40-char-sha)"]
    ID["srmccray/identity-service (auth.stephenmccray.com)"]
    MR["srmccray/movie-ranking-v2 (movies.stephenmccray.com)"]
    P3["Project #3+ (new serverless services)"]

    CDK -->|infra/ constructs| ID
    CDK -->|infra/ constructs| MR
    CDK -->|infra/ constructs| P3
    CI -->|CLI, hooks, reusable deploy workflow| ID
    CI -->|CLI, hooks, reusable deploy workflow| MR
    CI -->|bootstrap + reusable workflows| P3
    CI -->|dogfooded CI gates| CDK
    ID -->|OIDC & JWKS via identity-client| MR
    ID -->|OIDC & JWKS via identity-client| P3
```

| Repository | Role | Consumes platform-cdk via |
|---|---|---|
| `srmccray/platform-cdk` | This library: the infrastructure *shape* of a service | — (CI from platform-ci) |
| `srmccray/platform-ci` | CI gates, git hooks, `reusable-deploy-serverless.yml`, which deploys stacks built from these constructs | — (reads the output keys this library emits) |
| `srmccray/identity-service` | Hosted OIDC/JWKS identity provider | `infra/package.json` SHA pin; `ids` overrides keep its live logical IDs |
| `srmccray/movie-ranking-v2` | FastAPI + React SPA app | `infra/package.json` SHA pin; defaults plus a standalone OIDC role stack |
| Project #3+ | New services | Pin + defaults (no `ids` overrides) |

The split: **platform-cdk** defines *what* gets deployed, **platform-ci** defines *how* it is checked and deployed, and each **service** owns its stack composition, names, secrets and runtime code.

| Module | Exports |
|---|---|
| OIDC | `createGitHubDeployRole`, `createGitHubPreflightRole`, `GitHubOidcRoleStack` |
| Edge routing | `createEdgeRouting` (CloudFront + private S3 OAC + SPA rewrite + HTTP API v2, throttles, cached behaviors) |
| Domain | `resolveCustomDomain`, `attachAliasRecords` (optional ACM / Route 53) |
| Serverless API | `createSiteBucket`, `createApiRepository`, `createContainerFunction` (ARM64 container Lambda + `live` alias), `emitStandardOutputs` |
| Monitoring | `ApiMonitoring` (SNS topic + 4 CloudWatch alarms) |

---

## Agent fast-path: give a new service its infrastructure

1. **Resolve the release SHA** from [releases](docs/reference/releases.md), never a branch or tag:
   ```bash
   PLATFORM_CDK_SHA=7f2192fc450d33fcb33156b9bb7074d35a28441f   # v0.2.0; check releases.md for newer
   ```
2. **Pin it in `infra/`** without lifecycle scripts, using `npm pkg set` (see [Install](#install-sha-pinned-no-lifecycle-scripts)).
3. **Write `infra/bin/app.ts`** from the [compiled agent stack template](docs/how-to/agent-new-project-onboarding.md#3-write-the-stack-from-the-template). Use the defaults and pass no `ids` overrides.
4. **Bootstrap once:** `cdk bootstrap`, deploy the OIDC role stack, set the GitHub secrets, and seed the first image. Follow [bootstrap a new service](docs/how-to/bootstrap-project.md).
5. **Deploy through platform-ci** `reusable-deploy-serverless.yml`. The standard output keys match its defaults (see the [naming and outputs reference](docs/reference/naming-and-outputs.md)).
6. **Before every infra merge:** `npx cdk diff` + `uv run platform-ci aws-preflight --check-diff-file <diff> --fail-on-replacement`.

---

## Hard invariants

1. **SHA pins only (ADR-0014):** use `git+https://github.com/srmccray/platform-cdk.git#<40-hex>`. Never `#main`, a tag, a semver range or `github:` shorthand; `platform-ci supply-chain` rejects all of these.
2. **No install-time code:** `dist/` is committed, and consumers install with `--ignore-scripts`. Never add `prepare`/`postinstall` scripts.
3. **Defaults are for new services (ADR-0013):** `ids` overrides and legacy options (`legacyWildcardScopes`, `enforceSSL: false`, `apiOriginDomain: "execute-api"`, `logging: { kind: "retention" }`) exist only so the two migrated services keep their live resources.
4. **Logical IDs are a public contract:** a construct ID change replaces live resources. That makes it a breaking change, and it needs a new release plus a zero-replacement consumer diff ([architecture](docs/explanation/architecture.md)).
5. **Upstream first:** change a construct here, record a release SHA, then bump consumers ([change a construct](docs/how-to/change-a-construct.md), [upgrade](docs/how-to/upgrade-platform-cdk.md)).

---

## Install (SHA-pinned, no lifecycle scripts)

`dist/` is committed, so nothing runs at install time. Pin the 40-character release SHA from [releases](docs/reference/releases.md):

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

The example is compiled and synthesized by `npm test` (`tests/readme.test.ts`) and installed from the recorded release SHA by `uv run pytest` (`tests_bdd/test_release_consumption.py`). It pulls `:latest` from the stack's own ECR repository, so a brand-new service needs the first-image step in [bootstrap a new service](docs/how-to/bootstrap-project.md#4-first-deploy-seed-the-image).

---

## Documentation map (Diataxis)

- **Start here:** [documentation home](docs/index.md) · [tutorial: build and synthesize your first stack](docs/tutorials/01-getting-started.md)
- **How-to guides:**
  - [Agent playbook: add platform-cdk to a service](docs/how-to/agent-new-project-onboarding.md)
  - [Bootstrap a new service](docs/how-to/bootstrap-project.md)
  - [Upgrade a consumer's platform-cdk SHA](docs/how-to/upgrade-platform-cdk.md)
  - [Migrate an existing service with zero replacements](docs/how-to/migrate-existing-service.md)
  - [Change or add a construct (upstream-first)](docs/how-to/change-a-construct.md)
- **Reference:** [constructs](docs/reference/constructs.md) · [naming and outputs](docs/reference/naming-and-outputs.md) · [releases](docs/reference/releases.md) · [SpecOps CLI](docs/reference/cli.md)
- **Explanation:** [architecture and polyrepo boundaries](docs/explanation/architecture.md) · [logical-ID map](docs/explanation/cdk-extraction-and-logical-id-map.md) · [CI and supply chain](docs/explanation/ci-and-supply-chain.md) · [project management as code](docs/explanation/project-management-as-code.md)

Sister repositories: [platform-ci](https://github.com/srmccray/platform-ci) (CI, hooks, deploy workflows; its [agent playbook](https://github.com/srmccray/platform-ci/blob/main/docs/how-to/agent-new-project-onboarding.md) covers the non-infra half of a new service) · [identity-service](https://github.com/srmccray/identity-service) (OIDC provider and `identity-client`).

---

## Develop platform-cdk

```bash
npm ci --ignore-scripts && uv sync --locked
npm test            # typecheck + node:test CDK assertions (parity, cdk-nag, properties, docs drift)
uv run pytest       # pytest-bdd scenarios bound to the TS suite + dist/CI gates
npm run check:dist  # dist/ must match src/ (commit `npm run build` output)
uv run spec-ops health
```

This repository is managed with SpecOps: see [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md), and [contributing](docs/contributing.md).
