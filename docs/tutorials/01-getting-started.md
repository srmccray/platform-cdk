# Tutorial: Build and Synthesize Your First platform-cdk Stack

This lesson builds a complete service stack from platform-cdk and synthesizes it to CloudFormation on your machine. It needs **no AWS account and no Docker**. By the end you will know what each factory creates, what the physical names look like, and which outputs the deploy workflow reads.

Time: about 15 minutes. Prerequisites: Node.js 22+, npm, git.

## Step 1: Create a scratch `infra/` project

```bash
mkdir -p hello-service/infra && cd hello-service/infra
npm init -y >/dev/null
printf 'ignore-scripts=true\nsave-exact=true\npackage-lock=true\n' > .npmrc
```

The `.npmrc` matches what `platform-ci supply-chain` requires of every Node directory in the polyrepo: no lifecycle scripts, exact versions, and a lockfile.

## Step 2: Pin platform-cdk and its peers

```bash
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#3884a30dc09cfa2dc8f21c56947c4fb09e1250a1"
npm install --ignore-scripts aws-cdk-lib@2.279.0 constructs@10.8.1
npm install --ignore-scripts --save-dev aws-cdk@2.1151.0 typescript@5.9.3 ts-node@10.9.2 @types/node@22.20.8
```

`3884a30…` is v0.1.0. [Releases](../reference/releases.md) lists newer SHAs. The pin is written with `npm pkg set` because `npm install <git-url>` would store `github:` shorthand, which the supply-chain gate rejects.

## Step 3: Add the CDK and TypeScript config

```bash
echo '{ "app": "npx ts-node --prefer-ts-exts bin/app.ts" }' > cdk.json
cat > tsconfig.json <<'JSON'
{
  "compilerOptions": {
    "target": "ES2022", "module": "commonjs", "lib": ["ES2022"],
    "strict": true, "esModuleInterop": true, "skipLibCheck": true, "noEmit": true
  },
  "include": ["bin/**/*.ts", "lib/**/*.ts"]
}
JSON
mkdir -p bin
```

## Step 4: Write the stack

Save this as `bin/app.ts`. It is the same code `npm test` compiles and synthesizes in platform-cdk, so it matches the pinned API.

```ts compiled-example:tutorial-first-stack
import * as cdk from "aws-cdk-lib";
import type { Construct } from "constructs";
import {
  ApiMonitoring,
  createApiRepository,
  createContainerFunction,
  createEdgeRouting,
  createSiteBucket,
  emitStandardOutputs,
  resolveStage,
} from "@srmccray/platform-cdk";

const SERVICE = "hello-service";

class HelloServiceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: cdk.StackProps & { stage: string }) {
    super(scope, id, props);
    const { stage } = resolveStage(props.stage);
    const ssmParameterPrefix = `/${SERVICE}/${stage}`;

    // Private, encrypted, TLS-only bucket for the SPA; served only through CloudFront OAC.
    const siteBucket = createSiteBucket(this);
    // ECR repository named hello-service-api[-stage]; the deploy workflow pushes images here.
    const repository = createApiRepository(this, { serviceName: SERVICE, stage });
    // ARM64 container Lambda plus a `live` alias, reading secrets from SSM under the prefix.
    const { fn, liveAlias } = createContainerFunction(this, {
      serviceName: SERVICE,
      stage,
      code: { kind: "ecr", repository, tagOrDigest: "latest" },
      ssmParameterPrefix,
      environment: { SSM_PARAMETER_PREFIX: `${ssmParameterPrefix}/` },
    });
    // CloudFront: the SPA from S3 by default; /api/* and /healthz go uncached to the HTTP API.
    const edge = createEdgeRouting(this, { serviceName: SERVICE, stage, siteBucket, apiHandler: liveAlias });
    // SNS topic plus 4 alarms: Lambda errors, throttles, p95 duration, and API 5XX.
    new ApiMonitoring(this, "Monitoring", { serviceName: SERVICE, stage, apiFunction: fn, httpApi: edge.httpApi });
    // SiteBucketName, DistributionId, LambdaFunctionName, EcrRepositoryUri, DomainUrl, ...
    emitStandardOutputs(this, { siteBucket, distribution: edge.distribution, fn, repository, httpApi: edge.httpApi });
  }
}

const app = new cdk.App();
const stage = String(app.node.tryGetContext("stage") ?? "prod");
const { nameSuffix } = resolveStage(stage);
new HelloServiceStack(app, `HelloServiceStack${nameSuffix}`, {
  stage,
  env: { account: process.env.CDK_DEFAULT_ACCOUNT ?? "123456789012", region: "us-east-1" },
});
```

## Step 5: Synthesize

```bash
npx tsc --noEmit
npx cdk synth --quiet
ls cdk.out/   # HelloServiceStack.template.json
```

Synthesis is offline: there is no custom domain, so there are no Route 53 lookups, and the fallback account id is used.

## Step 6: Read what you built

```bash
T=cdk.out/HelloServiceStack.template.json
node -e 'const t=require("./'$T'");const c={};for(const r of Object.values(t.Resources))c[r.Type]=(c[r.Type]||0)+1;console.table(c)'
node -e 'console.log(Object.keys(require("./'$T'").Outputs))'
grep -o '"FunctionName": "[^"]*"' $T
```

Things to notice:
- **Logical IDs** are stable, readable construct IDs such as `SiteBucket`, `ApiRepository`, `ApiFunction`, `LiveAlias`, `HttpApi` and `SiteDistribution`, plus CDK's hash. There is no wrapper prefix, because the factories attach resources directly to your stack (ADR-0013).
- **Physical names** follow `<service>-api[-stage]`: the function and repository are `hello-service-api`. [Naming and outputs](../reference/naming-and-outputs.md) lists them all.
- **Outputs** are the standard keys that platform-ci's `reusable-deploy-serverless.yml` reads by default.

## Step 7: Synthesize a second stage

```bash
npx cdk synth --quiet -c stage=dev
grep -o '"FunctionName": "[^"]*"' cdk.out/HelloServiceStack-dev.template.json   # hello-service-api-dev
```

Every physical name gets the `-dev` suffix, so a non-prod stage can live in the same account as prod.

## Where next

- To deploy this for real, follow [bootstrap a new service](../how-to/bootstrap-project.md). It covers the OIDC roles, GitHub secrets, the first image, and wiring platform-ci.
- Before writing a production stack, read the [agent playbook](../how-to/agent-new-project-onboarding.md). It adds the OIDC role stack, a custom domain and the guardrails.
- To change a factory's behavior, read [change a construct](../how-to/change-a-construct.md) instead of patching it locally.
