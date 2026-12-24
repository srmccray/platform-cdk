Feature: Agent-first consumer documentation cannot drift from the code (US-0007, TASK-0018)

  Scenario: Every public export is documented in the construct reference
    Given the symbols exported from src/index.ts, values and types
    When Dev runs `npm test`
    Then every exported symbol appears in an inline code span in docs/reference/constructs.md

  Scenario: Every relative link in the consumer docs resolves
    Given README.md and every Markdown file under docs/ outside docs/project/
    When Dev runs `npm test`
    Then every relative Markdown link target exists in the repository

  Scenario: Compiled docs examples type-check and synthesize cleanly
    Given the stack templates marked as compiled examples in the tutorial and the agent playbook
    When Dev runs `npm test`
    Then each type-checks under the repository's strict compiler options and synthesizes with zero unsuppressed AwsSolutions errors
