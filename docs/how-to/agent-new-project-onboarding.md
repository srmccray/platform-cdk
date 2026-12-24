# How-To: AI Agent Playbook — Add platform-cdk to a New Project

For Antigravity/Gemini (`GEMINI.md`, `.agents/skills/`), Claude Code (`CLAUDE.md`), and Cursor (`.cursorrules`) agents starting "Project #3+" infrastructure. Pair this with platform-ci's `docs/how-to/agent-new-project-onboarding.md`, which covers CI, the SpecOps scaffolding, and hooks.

## 1. Resolve the SHA (never a branch or tag)

```bash
PLATFORM_CDK_SHA=$(gh api repos/srmccray/platform-cdk/commits/main --jq .sha)   # or the SHA in docs/reference/releases.md
```

## 2. Install into `infra/`

```bash
cd infra
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#${PLATFORM_CDK_SHA}"
npm install --save-exact --ignore-scripts aws-cdk-lib@2.279.0 constructs@10.8.1
npm ci --ignore-scripts
```

Write the pin with `npm pkg set` (or edit `package.json` by hand). `npm install <git-url>` rewrites it to `github:` shorthand, which `platform-ci supply-chain` (`node-pins`) rejects: it accepts only `git+https://github.com/<owner>/<repo>#<40-hex>`.

Add `infra` to `[tool.platform_ci.supply_chain] node_dirs` so `platform-ci supply-chain` checks the exact pins.

## 3. Write the stack

Start from the README example (it is compiled and synthesized by platform-cdk's own tests). Defaults are the "Project #3" defaults: never pass `ids` overrides in a new service, because they exist only for migrations.

## 4. Wire deploy

1. Deploy the standalone `GitHubOidcRoleStack` once (or `createGitHubDeployRole`/`createGitHubPreflightRole` in the app stack), then store its `DeployRoleArn` / `PreflightRoleArn` outputs as the repository **secrets** `AWS_DEPLOY_ROLE_ARN` / `AWS_PREFLIGHT_ROLE_ARN`.
2. Call platform-ci `reusable-deploy-serverless.yml`. Its `*-output-key` inputs default to the standard keys (`SiteBucketName`, `DistributionId`, …) that `emitStandardOutputs` produces, so a new service passes none of them.
3. Configure `[tool.platform_ci.aws]` (`stack_prefix`, `ssm_prefix`, `function_name`, `ecr_repo_name`, `bucket_prefix`) to match the factory names: `<service>-api[-stage]`.

## 5. Guardrails for agents

| Do | Don't |
|---|---|
| Pin 40-char SHAs in `package.json`, `pyproject.toml`, and workflow `uses:` | Use `#main`, `@v1`, or `^` ranges |
| Install with `--ignore-scripts` (platform-cdk ships a built `dist/`) | Add `prepare`/`postinstall` scripts to build platform-cdk |
| Add your own `suppressNagRules` reason for routes added via `configureHttpApi` | Disable cdk-nag or use reasonless suppressions |
| Keep the stack id stable once deployed | Rename stacks or construct IDs (CloudFront origin IDs and logical IDs change) |
| Run `npx cdk diff` + `platform-ci aws-preflight --fail-on-replacement` before every infra merge | Merge infra changes on synth alone |
| Change platform-cdk upstream (new task + release SHA) when a construct needs a new knob | Fork or copy construct code into the service |
