---
id: '0018'
title: Agent-first polyrepo documentation with export, link, and example drift gates
status: Refined
created: 2026-12-24
target_bc: core
dependencies:
- TASK-0013
- TASK-0015
governing_adrs:
- ADR-0001
- ADR-0002
- ADR-0003
- ADR-0006
- ADR-0013
- ADR-0014
- ADR-0015
governing_prds:
- PRD-0006
governing_stories:
- US-0007
---

# TASK-0018: Agent-first polyrepo documentation with export, link, and example drift gates

## Summary
Write platform-cdk's documentation for the agents that consume it from other polyrepo services, matching platform-ci (TASK-0020 there) and identity-service:
1. **README:**
   - A polyrepo topology diagram (Mermaid; GitHub renders it), a consumers table, and an agent fast-path.
   - Hard invariants: SHA pins, `ignore-scripts`, committed `dist/`, defaults for new services, logical-ID stability, and upstream-first changes.
   - A documentation map. The tested `readme-example` block stays.
2. **`docs/index.md`:** polyrepo position, an agent call-out, and the quadrant map. Remove the dead `visualizer/` link.
3. **Tutorial (`tutorials/01-getting-started.md`):** replace the SpecOps stub with "Build and synthesize your first platform-cdk stack", using a compiled example.
4. **How-to guides:**
   - Rewrite `bootstrap-project.md` as the new-service runbook. It covers: `infra/` layout and `bin/app.ts` context and env wiring; the OIDC role stack first; GitHub secrets and vars; the ECR first-image problem; and platform-ci's `reusable-deploy-serverless.yml`.
   - Expand `agent-new-project-onboarding.md` with: a decision table, a compiled stack template, a pitfalls catalog from the two cutovers, and a verification checklist.
   - Add `upgrade-platform-cdk.md`, which bumps a consumer pin with zero-replacement evidence.
   - Add `change-a-construct.md`, the upstream-first change and release flow.
5. **Reference:**
   - Complete `constructs.md`: every value and type export, plus `PLATFORM_CDK_VERSION`.
   - Add `naming-and-outputs.md`: physical names per stage, output keys mapped to `reusable-deploy-serverless.yml` inputs, `[tool.platform_ci.aws]`, and GitHub secrets and vars.
   - Note the release process in `releases.md`.
6. **Explanation and contributing:**
   - Add `architecture.md`: what belongs in platform-cdk versus a service, design principles, and what counts as a breaking change.
   - Expand `project-management-as-code.md` and `contributing.md`.
7. **Drift gates:** `tests/docs.test.ts`, bound by `tests_bdd/features/consumer_docs.feature`, checks:
   - export coverage, using the TypeScript checker over `src/index.ts`
   - relative-link resolution
   - compiled examples (tutorial and playbook): type-check and nag-clean synth

## Acceptance Criteria

```gherkin
Scenario: Every public export is documented in the construct reference
  Given the symbols exported from src/index.ts, values and types
  When Dev runs `npm test`
  Then every exported symbol appears in an inline code span in docs/reference/constructs.md
```

```gherkin
Scenario: Every relative link in the consumer docs resolves
  Given README.md and every Markdown file under docs/ outside docs/project/
  When Dev runs `npm test`
  Then every relative Markdown link target exists in the repository
```

```gherkin
Scenario: Compiled docs examples type-check and synthesize cleanly
  Given the stack templates marked as compiled examples in the tutorial and the agent playbook
  When Dev runs `npm test`
  Then each type-checks under the repository's strict compiler options and synthesizes with zero unsuppressed AwsSolutions errors
```

## Property Invariants
- n/a (documentation). The drift gates are exhaustive over the export set, the link set, and the marked examples.

## Mutation Testing Scope
- n/a: no `src/` change, and `dist/` stays byte-identical.

## Definition of Done
1. Every docs file stays under 400 lines, and `uv run spec-ops health` reports 0 violations.
2. `npm test`, `npm run check:dist`, `uv run pytest`, `uv lock --check` and `uv run platform-ci invariants --all` pass, and `uv run platform-ci build-docs` renders the site.
3. No logical ID, construct behavior or release SHA changes.
