#!/usr/bin/env node
/**
 * Regenerate golden consumer CloudFormation fixtures used by the logical-ID
 * parity tests (PRD-0005). Synthesizes each consumer's live `infra/` app with
 * fixed, lookup-free context into a temp dir, strips CDK bookkeeping, and
 * writes tests/fixtures/consumers/<Stack>.template.json + PROVENANCE.json.
 *
 * Usage: node scripts/regen-consumer-fixtures.mjs [projectsDir]
 * (defaults to the parent directory of this repository)
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const projectsDir = resolve(process.argv[2] ?? join(repoRoot, ".."));
const outDir = join(repoRoot, "tests/fixtures/consumers");

export const FIXTURE_ENV = {
  CDK_DEFAULT_ACCOUNT: "123456789012",
  CDK_DEFAULT_REGION: "us-east-1",
};
const SHARED_CONTEXT = {
  hostedZoneId: "Z0TESTZONE",
  certificateArn: "arn:aws:acm:us-east-1:123456789012:certificate/test",
};
const CONSUMERS = [
  {
    repo: "identity-service",
    stacks: ["IdentityServiceStack"],
    context: { ...SHARED_CONTEXT, alertEmail: "ops@example.com" },
  },
  {
    repo: "movie-ranking-v2",
    stacks: ["MovieRankingV2Stack", "MovieRankingOidcRoleStack"],
    context: SHARED_CONTEXT,
  },
];

const PLACEHOLDER_ACCOUNT = FIXTURE_ENV.CDK_DEFAULT_ACCOUNT;

/**
 * The CDK CLI resolves the account from local AWS credentials and overrides
 * CDK_DEFAULT_ACCOUNT, so read the account the assembly actually used and
 * replace it with the placeholder: real account IDs never enter fixtures.
 */
function resolvedAccounts(synthOut) {
  const manifest = JSON.parse(readFileSync(join(synthOut, "manifest.json"), "utf8"));
  const accounts = new Set();
  for (const artifact of Object.values(manifest.artifacts ?? {})) {
    const m = /^aws:\/\/(\d{12})\//.exec(artifact.environment ?? "");
    if (m && m[1] !== PLACEHOLDER_ACCOUNT) accounts.add(m[1]);
  }
  return [...accounts];
}

function scrubAccounts(json, accounts) {
  let text = JSON.stringify(json);
  for (const account of accounts) text = text.split(account).join(PLACEHOLDER_ACCOUNT);
  if (/\b(?!123456789012)\d{12}\b/.test(text.replace(/[0-9a-f]{64}/g, ""))) {
    throw new Error("Unscrubbed 12-digit account-like number remains in fixture");
  }
  return JSON.parse(text);
}

function strip(template) {
  const resources = {};
  for (const [id, res] of Object.entries(template.Resources ?? {})) {
    if (res.Type === "AWS::CDK::Metadata") continue;
    const { Metadata: _metadata, ...rest } = res;
    resources[id] = rest;
  }
  return { Resources: resources, Outputs: template.Outputs ?? {} };
}

const provenance = { env: FIXTURE_ENV, consumers: {} };
for (const consumer of CONSUMERS) {
  const repoDir = join(projectsDir, consumer.repo);
  const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();
  const synthOut = mkdtempSync(join(tmpdir(), `${consumer.repo}-synth-`));
  const ctxArgs = Object.entries(consumer.context).flatMap(([k, v]) => ["--context", `${k}=${v}`]);
  execFileSync("npx", ["cdk", "synth", "-q", "-o", synthOut, ...ctxArgs], {
    cwd: join(repoDir, "infra"),
    env: { ...process.env, ...FIXTURE_ENV },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (const stack of consumer.stacks) {
    const raw = JSON.parse(readFileSync(join(synthOut, `${stack}.template.json`), "utf8"));
    const clean = scrubAccounts(strip(raw), resolvedAccounts(synthOut));
    writeFileSync(join(outDir, `${stack}.template.json`), `${JSON.stringify(clean, null, 2)}\n`);
  }
  provenance.consumers[consumer.repo] = { sha, stacks: consumer.stacks, context: consumer.context };
}
writeFileSync(join(outDir, "PROVENANCE.json"), `${JSON.stringify(provenance, null, 2)}\n`);
console.log(`Wrote fixtures for ${CONSUMERS.map((c) => c.repo).join(", ")} to ${outDir}`);
