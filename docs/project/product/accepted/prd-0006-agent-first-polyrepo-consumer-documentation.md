---
id: '0006'
title: Agent-First Polyrepo Consumer Documentation
status: Accepted
created: 2026-12-24
target_persona: Dev
component: core
---

# PRD-0006 — Agent-First Polyrepo Consumer Documentation

## Who this is for

- **Dev**: Usually an autonomous coding agent (Claude Code, Antigravity/Gemini, Cursor) that builds or maintains a service in the `srmccray` polyrepo, alongside `platform-ci` (CI, hooks, deploy workflows) and `identity-service` (OIDC). It reads this repository's README and Diataxis docs to choose factories, pin a SHA, wire the deploy, and upgrade safely, without reading `src/`.

## What the person cannot do today

- The README and docs cover the migration of the two existing consumers well. They do not explain where platform-cdk sits in the polyrepo, how a new service's `bin/app.ts`, OIDC bootstrap and first deploy fit together, how to upgrade a pinned SHA, or how to change a construct upstream.
- The tutorial and bootstrap how-to are generic SpecOps stubs. About a dozen public value and type exports are missing from the construct reference, and nothing fails when a new export goes undocumented.
- `docs/index.md` links a `visualizer/` page that the Pages site does not serve.

## What good looks like

1. The README and `docs/index.md` open with the polyrepo topology, an agent fast-path, and hard invariants, matching `platform-ci` and `identity-service`.
2. An agent can go from an empty `infra/` to a deployed stack using only: the tutorial, the bootstrap how-to, the agent playbook, the naming-and-outputs reference, and platform-ci's playbook.
3. Upgrading a pin and adding a construct knob each have a runbook with the same zero-replacement evidence the cutovers used.
4. Drift gates in `npm test` fail when a public export is undocumented, a relative docs link breaks, or a compiled docs example stops type-checking or synthesizing.

## What this does not do

- Change any construct behavior, logical ID, or the release SHA.
- Replace `platform-ci`'s own CI/bootstrap documentation; this repository links to it.

## Checkable Outcomes

1. Every symbol exported from `src/index.ts` appears in an inline code span in `docs/reference/constructs.md`.
2. Every relative Markdown link in `README.md` and `docs/` (outside `docs/project/`) resolves to a file in the repository.
3. The tutorial and agent-playbook stack templates type-check under the repository's strict compiler options and synthesize with zero unsuppressed cdk-nag errors.

## Linked User Stories

- [`US-0007`: Onboard, upgrade, and extend platform-cdk from agent-first docs that cannot drift from the exports](../../user_stories/accepted/us-0007-onboard-upgrade-and-extend-platform-cdk-from-agent-first-docs.md)

## Implementing Backlog Tasks

- [`TASK-0018`: Agent-first polyrepo documentation with export, link, and example drift gates](../../backlog/complete/0018-agent-first-polyrepo-documentation-with-drift-gates.md)
