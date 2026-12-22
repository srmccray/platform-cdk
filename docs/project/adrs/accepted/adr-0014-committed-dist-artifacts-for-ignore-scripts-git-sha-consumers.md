# ADR-0014: Committed `dist/` Artifacts for `ignore-scripts=true` Git-SHA Consumers

## Status
Accepted

## Date
2026-12-21

## Context
Per polyrepo supply-chain rules (ADR-0011 / ADR-0020), every consumer repository configures `infra/.npmrc` with `ignore-scripts=true` and runs `npm ci --ignore-scripts`. When consuming `@srmccray/platform-cdk` via `git+https://github.com/srmccray/platform-cdk.git#<40-char-sha>`, npm skips `prepare` lifecycle scripts, so a TypeScript-only git repository without prebuilt `.js`/`.d.ts` files cannot be imported.

## Decision
1. Compile TypeScript sources (`src/**/*.ts`) to `dist/` (`dist/index.js`, `dist/index.d.ts`) via `npm run build` (`tsc -p tsconfig.build.json`) and **commit `dist/` to git**.
2. Enforce `npm run check:dist` (`npm run build && git diff --exit-code dist`) in `platform-cdk`'s CI workflow so `dist/` never drifts from `src/`.

## Consequences
- **Positive**: Downstream repos install `platform-cdk` by 40-char commit SHA with `npm ci --ignore-scripts` and zero npm registry tokens.
- **Negative**: PRs modifying `src/` in `platform-cdk` must include regenerated `dist/` files in the commit.
