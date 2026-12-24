# Explanation: Architecture and Polyrepo Boundaries

## Why platform-cdk exists

`identity-service` and `movie-ranking-v2` grew the same infrastructure independently: a private S3 SPA behind CloudFront, an HTTP API v2 to an ARM64 container Lambda with a `live` alias, ECR, GitHub OIDC deploy roles and CloudWatch alarms. The CDK was duplicated with small differences that turned out to matter in production (origin-domain strategy, log retention mode, TLS enforcement, output names). Fixes landed in one repository and not the other.

platform-cdk is the single copy. It was extracted with **logical-ID parity**: both services now synthesize byte-identical templates (apart from CDK metadata) from the shared code, and both cutovers deployed with zero CloudFormation replacements. The [logical-ID map](cdk-extraction-and-logical-id-map.md) and the cutover records in [migrate an existing service](../how-to/migrate-existing-service.md) have the details.

## The three-way split

```text
   platform-cdk                   platform-ci                       service repo
   ------------                   -----------                       ------------
   what is deployed:              how it is checked and shipped:     what is unique:
   resource shapes, secure        lint/test/supply-chain gates,      stack composition, names,
   defaults, IAM scoping,         hooks, image build + scan,         domain, SSM secrets, app
   logical IDs, output keys  -->  cdk deploy, alias promotion,  -->  code, alert email, its own
                                  smoke checks + rollback            SpecOps backlog
```

The contract between platform-cdk and platform-ci is narrow and explicit: the **output keys** (`STANDARD_OUTPUT_KEYS`, ADR-0015), the **physical names** the workflow inputs refer to, and the **role permissions** the workflow needs. All three are listed in [naming and outputs](../reference/naming-and-outputs.md). Neither repository imports the other's code. platform-cdk uses platform-ci only as a dev-time CI dependency (dogfooding its gates).

Each repository owns its own `docs/project/` PMaC graph and backlog. A cross-repo change is a task in each affected repository, linked in prose, never one task that edits several repositories.

## Design principles

1. **Scope-attaching factories, not wrapper constructs (ADR-0013).** `createEdgeRouting(this, …)` puts resources directly on your stack, so logical IDs are short construct IDs (`SiteDistribution`), not `Edge/SiteDistribution`. This made zero-replacement migration possible and keeps templates readable. The cost is that two calls to the same factory in one stack would collide. Each factory is meant to be called once per stack, or with distinct `ids`.
2. **Defaults are the new-service contract; overrides are a migration tool.** Every factory accepts an `ids` bag and a few legacy switches (`legacyWildcardScopes`, `enforceSSL: false`, `apiOriginDomain: "execute-api"`, `logging: { kind: "retention" }`). They exist so identity-service could keep its live resource IDs and settings. A new service that passes them inherits technical debt for no reason.
3. **Secure by default.** Buckets block public access, are encrypted and TLS-only, and CloudFront reads them through OAC. Functions run on ARM64 without a VPC, with active tracing and a scoped SSM prefix. Deploy roles are scoped to the service's stack, bucket, repository and function patterns. Every intentional cdk-nag finding carries a written suppression reason, checked by the nag suite.
4. **Zero install-time code (ADR-0014).** `dist/` is committed and consumers install with `--ignore-scripts`, so installing platform-cdk runs nothing. `npm run check:dist` keeps `dist/` equal to `src/`.
5. **Pinned by commit SHA.** Branches and tags move; SHAs do not. The supply-chain gate in every consumer enforces `git+https://…#<40-hex>`.
6. **Upstream first.** A construct change lands here with tests and a release SHA before any consumer uses it. Consumers never patch construct behavior locally.

## What counts as a breaking change

For a CDK library, "breaking" is about **live resources**, not TypeScript signatures. In order of severity:

| Change | Effect on a consumer that bumps the pin | Treatment |
|---|---|---|
| Construct ID or physical name changes | CloudFormation **replaces** the resource (new bucket, new distribution, new function name), with possible data loss or downtime | Avoid. If unavoidable: keep the old ID reachable through `ids`, release as major, and document the override |
| Unconditional new resource or stricter default | Additive `[+]` or in-place policy changes on deploy | Prefer opt-in. Otherwise, minor release with the exact diff in the release notes |
| Output key rename | No replacement, but deploy workflows reading the old key break | Treat as breaking. Offer it as a `legacyAliases`-style option |
| New optional prop or export | No template change | Minor release |
| Type-only or docs change | None | Patch |

Every consumer bump is therefore verified the same way: identical (or explained) synth, then a live `cdk diff` gated by `platform-ci aws-preflight --fail-on-replacement` ([upgrade](../how-to/upgrade-platform-cdk.md)).

## How the guarantees are enforced

| Guarantee | Enforcement |
|---|---|
| Existing consumers' logical IDs and outputs stay fixed | Golden consumer fixtures plus parity tests (`tests/parity/`) |
| No unexplained cdk-nag findings | Nag suite over every exported construct |
| `dist/` matches `src/` | `npm run check:dist` in CI |
| A recorded release installs and synthesizes with no scripts | `tests_bdd/test_release_consumption.py` |
| Docs match the exports, links resolve, examples compile and synthesize | `tests/docs.test.ts` |
| Pins, lockfiles, file length, PMaC graph | platform-ci `supply-chain`, `invariants`, `specops-guard` and `spec-ops health` in CI |

## Non-goals

- **A general-purpose CDK library.** The constructs encode one serverless archetype used across this polyrepo. Other shapes (VPC services, containers on ECS, databases) belong in the service until two services need them.
- **Deploying anything.** platform-cdk never touches AWS. Its tests synthesize offline.
- **Owning service policy.** Names, domains, secrets, alert routing and the decision to deploy stay with each service.
