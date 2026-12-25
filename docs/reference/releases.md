# Reference: Releases

Consume platform-cdk by **40-character commit SHA** (ADR-0014), never by branch or tag. Tags are annotations for humans.

Newest release last. The **Contents** column states the consumer impact of each release (no-op, additive with the exact resources, or breaking with the required `ids` override), so an agent can predict its `cdk diff` before bumping ([upgrade](../how-to/upgrade-platform-cdk.md)).

| Version | Tag | Commit SHA | Contents |
|---|---|---|---|
| 0.1.0 | `v0.1.0` | `3884a30dc09cfa2dc8f21c56947c4fb09e1250a1` | Initial release; consumed by identity-service and movie-ranking-v2 (both zero-replacement). OIDC roles and standalone stack, optional custom domain, edge routing (throttles, cached behaviors), site bucket, ECR repository, ARM64 container Lambda, standard outputs, `ApiMonitoring`; consumer-parity and cdk-nag suites; dogfooded platform-ci CI. |
| 0.2.0 | `v0.2.0` | `7f2192fc450d33fcb33156b9bb7074d35a28441f` | Additive. New `createScheduledInvocation` (TASK-0019): an EventBridge Scheduler `CfnSchedule` that invokes a function's live alias, with a least-privilege role (trusted by `scheduler.amazonaws.com`, conditioned on `aws:SourceAccount`, `lambda:InvokeFunction` on the target only) and an optional SSE-SQS dead-letter queue. Consumers that do not call it get unchanged templates (no-op bump for identity-service and movie-ranking-v2). First consumer: local-weather. |

```bash
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#7f2192fc450d33fcb33156b9bb7074d35a28441f"
npm install --ignore-scripts
```

Write the pin with `npm pkg set` (or edit `package.json` by hand). `npm install <git-url>` rewrites it to `github:` shorthand, which `platform-ci supply-chain` (`node-pins`) rejects: it accepts only `git+https://github.com/<owner>/<repo>#<40-hex>`.

`tests_bdd/test_release_consumption.py` packs the recorded SHA (`git archive` + `npm pack --ignore-scripts`), installs it into a scratch project with `--ignore-scripts`, and synthesizes the README example from it (synthesis itself needs no network).

## How releases are cut

A release is a commit on `main` with a rebuilt `dist/`, a bumped `PLATFORM_CDK_VERSION`, and a `vX.Y.Z` tag. Its full SHA is recorded in the table above. The steps are in [change a construct](../how-to/change-a-construct.md#6-cut-a-release). Commits after the newest row are unreleased: they can be pinned, but they have not been through a recorded consumer-impact review.
