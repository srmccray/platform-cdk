Feature: Committed dist/ freshness gate (US-0005, TASK-0011)

  Scenario: check:dist fails on uncommitted build drift
    Given a working tree where src/ changed but dist/ was not rebuilt
    When Robin runs `npm run check:dist`
    Then the command exits non-zero, and exits 0 after `npm run build` output is committed
