# How-To: Upgrade a Consumer's platform-cdk SHA

Use this to move a service's `infra/` from one platform-cdk release SHA to another. It reuses the evidence standard from the identity-service and movie-ranking-v2 cutovers: **identical synth unless the release notes say otherwise, and a live `cdk diff` with zero replacements**.

An upgrade is an infra-only PR. Don't mix it with application changes.

## 1. Read what changed

1. Find the target row in [releases](../reference/releases.md). Use its 40-character SHA, never `main`.
2. Read the commits between the two SHAs:
   ```bash
   gh api repos/srmccray/platform-cdk/compare/<OLD_SHA>...<NEW_SHA> --jq '.commits[].commit.message' | head -50
   ```
3. Classify each change for **your** stack:
   - **No-op:** your synth will be identical.
   - **Additive:** a new resource or policy statement, which must appear as `[+]` only.
   - **Breaking:** a logical ID or physical name changes, which means a replacement. The release notes must say so and give the `ids` override that keeps the old ID; apply it.

## 2. Record a baseline synth (before touching the pin)

Synthesize every stage and context you deploy. Write the output **outside the repository**: if the image asset directory is the repo root, an in-repo `cdk.out` gets copied into itself.

```bash
OUT=$(mktemp -d)
cd infra && npm ci --ignore-scripts
npx cdk synth --quiet -o "$OUT/before"
npx cdk synth --quiet -c stage=staging -o "$OUT/before-staging"   # each extra stage/context you use
```

## 3. Bump the pin

```bash
npm pkg set "dependencies.@srmccray/platform-cdk=git+https://github.com/srmccray/platform-cdk.git#<NEW_SHA>"
npm install --ignore-scripts
git diff --stat package.json package-lock.json   # only the platform-cdk entry should change
```

If the release changes the `aws-cdk-lib`/`constructs` peer versions, update those exact pins in the same PR.

## 4. Compare templates

```bash
npx tsc --noEmit && npm test
npx cdk synth --quiet -o "$OUT/after"
cat > "$OUT/cmp.js" <<'JS'
const [a, b] = process.argv.slice(2).map((f) => require(f));
const strip = (t) => { const c = JSON.parse(JSON.stringify(t)); delete c.Metadata;
  for (const r of Object.values(c.Resources ?? {})) delete r.Metadata;
  delete (c.Resources ?? {}).CDKMetadata; delete (c.Conditions ?? {}).CDKMetadataAvailable; return c; };
const [x, y] = [strip(a), strip(b)];
const ids = new Set([...Object.keys(x.Resources), ...Object.keys(y.Resources)]);
const diff = [...ids].filter((id) => JSON.stringify(x.Resources[id]) !== JSON.stringify(y.Resources[id]));
console.log(`${Object.keys(x.Resources).length} vs ${Object.keys(y.Resources).length} resources; changed: ${diff.join(", ") || "none"}`);
console.log(`outputs identical: ${JSON.stringify(x.Outputs) === JSON.stringify(y.Outputs)}`);
JS
node "$OUT/cmp.js" "$OUT/before/MyServiceStack.template.json" "$OUT/after/MyServiceStack.template.json"
```

Expect `changed: none` and `outputs identical: true` for a no-op upgrade. Explain every changed resource against step 1. The Docker image asset hash is part of the function resource, so an unexplained change there means the asset context changed (check `exclude`).

## 5. Diff against the live stack

```bash
npx cdk diff MyServiceStack > "$OUT/diff.txt" 2>&1
sed -e "s/$(aws sts get-caller-identity --query Account --output text)/<account>/g" "$OUT/diff.txt" > "$OUT/diff.redacted.txt"
uv run platform-ci aws-preflight --check-diff-file "$OUT/diff.redacted.txt" --fail-on-replacement
```

`There were no differences` or additive `[+]` lines only, with **0 `requires replacement` and 0 `[-]`**. Also redact hosted zone ids if the diff prints them. If the service has a standalone OIDC role stack, diff it too. It deploys manually, so any difference needs a separate operator decision.

## 6. Open the PR

Title: `chore(infra): bump platform-cdk to <short-sha>`. The body has:

| Evidence | Content |
|---|---|
| Release | old SHA → new SHA, link to the releases row |
| Synth | per stage/context: resource counts, `changed: none` or the explained list |
| Live diff | the redacted `cdk diff` summary and the `aws-preflight` result |
| Gates | `npm test`, `platform-ci supply-chain`, `invariants --all` |

Merging deploys in most services, so the stack owner decides when to merge. After deploy, run `uv run platform-ci smoke-check --base-url https://<host>` and check that the CloudFormation events show only `UPDATE_COMPLETE` for the expected resources.

## Rolling back

Revert the PR. The previous SHA's templates are the baseline you recorded in step 2, so the revert's `cdk diff` should invert the upgrade's diff exactly.
