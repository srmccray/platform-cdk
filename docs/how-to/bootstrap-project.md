# How-To: Bootstrap a New Service's Infrastructure

This takes a new service from an `infra/` that synthesizes (see the [agent playbook](agent-new-project-onboarding.md)) to its first deploy through platform-ci. Run it once per service and AWS account. Every later change ships through `deploy.yml`.

Assumptions: the stack follows the playbook template (app stack `MyServiceStack` plus `MyServiceStackOidcRoles`), the region is `us-east-1`, and the repository already has platform-ci CI and hooks (platform-ci's `platform-ci bootstrap`).

> **Status:** local-weather (Project #3) ran steps 1–5 end to end on 2026-12-24 with platform-cdk v0.2.0. Its first deploy took about 7 minutes (CloudFront, ACM and Route 53 included), and the first CI release then passed migrations, the static sync, the image smoke test and Trivy, and the live smoke check. The two pitfalls it hit are noted in step 4. If a later project deviates, fix this page in the same PR.

## 1. Prepare the AWS account (once per account and region)

```bash
export AWS_PROFILE=<admin-profile>   # human credentials; CI never uses these
npx --prefix infra cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/us-east-1
```

The deploy role works by assuming the CDK bootstrap roles (`cdk-hnb659fds-*`). Without a bootstrapped account, the GitHub deploy fails. If the account uses a non-default qualifier, pass `cdkQualifier` to the role factories.

## 2. Store runtime secrets in SSM

Put every secret the app reads under the stack's prefix as a `SecureString`, for example `/my-service/prod/DATABASE_URL`. The function role may read only `/<service>/<stage>/*`. The app finds the prefix in `SSM_PARAMETER_PREFIX`.

```bash
aws ssm put-parameter --name /my-service/prod/DATABASE_URL --type SecureString --value '<value>'
```

## 3. Deploy the OIDC role stack and set GitHub secrets

```bash
cd infra
npm ci --ignore-scripts && npx tsc --noEmit
npx cdk deploy MyServiceStackOidcRoles --require-approval never
aws cloudformation describe-stacks --stack-name MyServiceStackOidcRoles \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output text
```

| GitHub setting | Value |
|---|---|
| Secret `AWS_DEPLOY_ROLE_ARN` | `DeployRoleArn` output |
| Secret `AWS_PREFLIGHT_ROLE_ARN` | `PreflightRoleArn` output (enables the IAM-simulation preflight on PRs) |
| Variables `DOMAIN_NAME`, `HOSTED_ZONE_ID` (and optionally `ACM_CERTIFICATE_ARN`) | Only with a custom domain |
| Variables `ENABLE_CDK_DEPLOY`, `ENABLE_SMOKE_CHECK` | `true` once the first deploy succeeds |

```bash
gh secret set AWS_DEPLOY_ROLE_ARN --body '<DeployRoleArn>'
gh secret set AWS_PREFLIGHT_ROLE_ARN --body '<PreflightRoleArn>'
```

The roles trust only `repo:<owner>/<repo>:*` tokens from GitHub's OIDC provider. If the account has no GitHub OIDC provider (`token.actions.githubusercontent.com`) yet, create it once in IAM first. The role stack references the provider; it does not create it. The role stack is deployed **manually**, and `deploy.yml` never updates it, so redeploy it by hand whenever platform-cdk changes the role policies (movie-ranking-v2 TASK-0113 is an example of that drift).

## 4. First deploy: seed the image

`createContainerFunction` with `code: { kind: "ecr", tagOrDigest: "latest" }` points the Lambda at `<repo>:latest` in the stack's **own** ECR repository. On the very first deploy that repository does not exist yet, so CloudFormation cannot create the function, and the platform-ci workflow runs `cdk deploy` before it pushes an image. Break the cycle once, from a machine with Docker:

```bash
cd infra
# a) Create everything, building the function image from the repo-root Dockerfile as a CDK asset.
npx cdk deploy MyServiceStack -c firstDeploy=true --require-approval never
# b) Push a first :latest into the stack's own repository.
REPO=$(aws cloudformation describe-stacks --stack-name MyServiceStack \
  --query "Stacks[0].Outputs[?OutputKey=='EcrRepositoryUri'].OutputValue" --output text)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker build --platform linux/arm64 --provenance=false -t "${REPO}:latest" .. && docker push "${REPO}:latest"
```

Two pitfalls from the first real run:

- **Keep the braces** in `"${REPO}:latest"`. In zsh, the macOS default shell, `"$REPO:latest"` applies the `:l` (lowercase) history modifier, and the push goes to a repository named `…-apiatest`.
- **Do not `COPY` Markdown in the Dockerfile.** The asset build in step 4a uses `DEFAULT_DOCKER_ASSET_EXCLUDES`, which contains `*.md`, so `COPY pyproject.toml uv.lock README.md ./` fails with `"/README.md": not found`. CI's plain `docker build` would pass, so the failure shows up only here. `uv export --no-emit-project` does not need the README.

From then on, never pass `firstDeploy`. The next `cdk deploy` (from CI) switches the function back to `<repo>:latest` in place, without replacing it. After that, the workflow pushes `:<git-sha>` and `:latest`, publishes a version and moves the `live` alias.

## 5. Hand over to CI

1. Add `.github/workflows/deploy.yml` calling `reusable-deploy-serverless.yml` at a pinned platform-ci SHA (template in the [playbook](agent-new-project-onboarding.md#4-wire-it-into-the-repository)).
2. Set `ENABLE_CDK_DEPLOY=true` and `ENABLE_SMOKE_CHECK=true`, then push to `main` or dispatch the workflow.
3. Watch it: CDK deploy, stack outputs, migrations, static sync, image build, smoke test, Trivy scan, push, `live` alias promotion, CloudFront invalidation, then the live smoke check (rolling the alias back on failure).
4. Verify by hand once:
   ```bash
   uv run platform-ci smoke-check --base-url "$(aws cloudformation describe-stacks --stack-name MyServiceStack \
     --query "Stacks[0].Outputs[?OutputKey=='DomainUrl'].OutputValue" --output text)"
   ```
5. If `alertEmail` is set, confirm the SNS subscription email. Until confirmed, alarms notify no one.

## 6. Record it

Following the PMaC rules in the service's own `docs/project/`, record the bootstrap in the task that delivered it: account bootstrap, role stack outputs (account id redacted), first-deploy run URL and smoke-check output. Never commit account ids, zone ids or role ARNs to public docs; write `<account>` and `<zone>`.

## Seed viewer-gate keys

Skip this unless the stack sets `viewerGate` on `createEdgeRouting`. Until a key exists, every page request is redirected to sign-in. That is safe, but nobody can see the site.

1. **Generate a secret** and store it where the app that mints the cookie reads it, for example SSM `/<service>/prod/SITE_SESSION_KEYS`:
   ```bash
   SECRET=$(openssl rand -base64 48 | tr '+/' '-_' | tr -d '=')
   ```
2. **Write it** to the store under a key id. The store ARN is a stack output, or find it with `aws cloudfront list-key-value-stores`:
   ```bash
   ETAG=$(aws cloudfront-keyvaluestore describe-key-value-store --kvs-arn "$KVS_ARN" --query ETag --output text)
   aws cloudfront-keyvaluestore put-key --kvs-arn "$KVS_ARN" --key k1 --value "$SECRET" --if-match "$ETAG"
   ```
3. **Rotate without logging anyone out:**
   1. Put `k2`.
   2. Switch the app to mint with `kid: "k2"`.
   3. Once the longest cookie lifetime has passed, delete `k1` with `aws cloudfront-keyvaluestore delete-key`.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `Not authorized to perform sts:AssumeRoleWithWebIdentity` | Wrong `githubRepo`, missing OIDC provider, or the workflow lacks `id-token: write` |
| `cdk deploy` in CI fails on `cdk-hnb659fds-*` roles or `/cdk-bootstrap/` parameters | Account not bootstrapped (step 1) or a different qualifier |
| `Source image … does not exist` | Step 4 skipped, or `:latest` deleted (ECR keeps the 10 newest images) |
| Deploy role denied on S3 or CloudFormation | App stack ID does not start with the role stack's `stackNamePrefix` |
| Certificate stuck in `PENDING_VALIDATION` | `hostedZoneId`/`hostedZoneName` missing or wrong, so no DNS validation records |
