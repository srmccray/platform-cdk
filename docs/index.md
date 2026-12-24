# platform-cdk Documentation

**platform-cdk** (`@srmccray/platform-cdk`) holds the shared AWS CDK v2 constructs behind every serverless service in the `srmccray` polyrepo. It provides CloudFront + private S3 SPA hosting, an HTTP API v2 in front of an ARM64 container Lambda with a `live` alias, ECR, optional custom domains, GitHub OIDC deploy and preflight roles, and CloudWatch alarms. Services pin it by 40-character commit SHA.

> **For AI coding agents:** if you are adding infrastructure to a service, start with the [agent playbook](how-to/agent-new-project-onboarding.md). It has a compiled stack template, a decision table and a pitfalls catalog. Then use the [construct reference](reference/constructs.md) and [naming and outputs](reference/naming-and-outputs.md). CI, hooks and the deploy workflow are documented in platform-ci.

---

## Polyrepo position

```text
                    platform-ci  (CI gates, hooks, reusable-deploy-serverless.yml)
                         |  deploys stacks and reads their output keys
                         v
  platform-cdk  --->  service infra/  (identity-service, movie-ranking-v2, Project #3+)
  (constructs,        bin/app.ts composes the factories; names, secrets and runtime
   SHA-pinned)        code stay in the service
```

| Concern | Owned by |
|---|---|
| Resource shapes, secure defaults, logical IDs, IAM scoping, output keys | **platform-cdk** (this repository) |
| Lint/test/supply-chain gates, git hooks, image build, deploy, smoke checks | **platform-ci** |
| Stack composition, service name, domain, SSM secrets, alarm email, app code | **each service** |
| Authentication (OIDC/JWKS) | **identity-service** |

Current consumers: `identity-service` (with `ids` overrides that preserve its live logical IDs) and `movie-ranking-v2` (defaults plus a standalone OIDC role stack). Both cutovers deployed with zero CloudFormation replacements. See the records in [migrate an existing service](how-to/migrate-existing-service.md).

---

## Diataxis quadrants

- **Tutorial:** [build and synthesize your first platform-cdk stack](tutorials/01-getting-started.md). Runs offline with no AWS account.
- **How-to guides:**
  - [Agent playbook: add platform-cdk to a service](how-to/agent-new-project-onboarding.md): decision table, compiled template, guardrails, pitfalls.
  - [Bootstrap a new service](how-to/bootstrap-project.md): CDK bootstrap, OIDC roles, GitHub secrets, first image, first deploy.
  - [Upgrade a consumer's platform-cdk SHA](how-to/upgrade-platform-cdk.md): bump the pin with zero-replacement evidence.
  - [Migrate an existing service](how-to/migrate-existing-service.md): the zero-replacement cutover runbook and both cutover records.
  - [Change or add a construct](how-to/change-a-construct.md): the upstream-first change and release flow in this repository.
- **Reference:**
  - [Construct API](reference/constructs.md): every export, prop, default and logical ID (drift-checked by `npm test`).
  - [Naming and outputs](reference/naming-and-outputs.md): physical names per stage, output keys, the platform-ci deploy contract.
  - [Releases](reference/releases.md): consumable SHAs.
  - [SpecOps CLI](reference/cli.md)
- **Explanation:**
  - [Architecture and polyrepo boundaries](explanation/architecture.md): what belongs here, design principles, and what counts as a breaking change.
  - [Logical-ID and parity map](explanation/cdk-extraction-and-logical-id-map.md)
  - [CI and supply-chain gates](explanation/ci-and-supply-chain.md) · [Project management as code](explanation/project-management-as-code.md) · [Upstream spec-ops fixes](explanation/upstream-spec-ops-fixes.md)
- **Working in this repository:** [operating manual](operating-manual.md) (mirror of `AGENTS.md`) · [contributing to the docs](contributing.md)
