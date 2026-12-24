# Reference: Releases

Consume platform-cdk by **40-character commit SHA** (ADR-0014), never by branch or tag. Tags are annotations for humans.

| Version | Tag | Commit SHA | Contents |
|---|---|---|---|
| 0.1.0 | `v0.1.0` | `3884a30dc09cfa2dc8f21c56947c4fb09e1250a1` | OIDC roles and standalone stack, optional custom domain, edge routing (throttles, cached behaviors), site bucket, ECR repository, ARM64 container Lambda, standard outputs, `ApiMonitoring`; consumer-parity and cdk-nag suites; dogfooded platform-ci CI. |

```bash
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#3884a30dc09cfa2dc8f21c56947c4fb09e1250a1"
npm install --ignore-scripts
```

Write the pin with `npm pkg set` (or edit `package.json` by hand). `npm install <git-url>` rewrites it to `github:` shorthand, which `platform-ci supply-chain` (`node-pins`) rejects: it accepts only `git+https://github.com/<owner>/<repo>#<40-hex>`.

`tests_bdd/test_release_consumption.py` packs the recorded SHA (`git archive` + `npm pack --ignore-scripts`), installs it into a scratch project with `--ignore-scripts`, and synthesizes the README example from it (synthesis itself needs no network).
