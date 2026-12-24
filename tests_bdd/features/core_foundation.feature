Feature: Core foundation and test harness (TASK-0001)

  Scenario: Test harness and shared kernel initialize cleanly
    Given a fresh clone with `npm ci --ignore-scripts` and `uv sync --locked`
    When Dev runs `npm test` and `uv run pytest`
    Then both exit 0, run the per-context test files, and resolveStage("dev") yields nameSuffix "-dev"
