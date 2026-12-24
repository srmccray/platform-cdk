Feature: Migration gates before consumers pin a SHA (US-0005, TASK-0011)

  Scenario: Consumer-equivalent stacks preserve every critical logical ID and output key
    Given fixture stacks equivalent to IdentityServiceStack and MovieRankingV2Stack built only from platform-cdk exports
    When Robin runs `npm test`
    Then every logical ID and output key in docs/explanation/cdk-extraction-and-logical-id-map.md is present in the synthesized templates

  Scenario: cdk-nag AwsSolutions checks pass with documented suppressions
    Given every exported construct synthesized in a test stack with AwsSolutionsChecks applied
    When Robin runs `npm test`
    Then there are 0 unsuppressed AwsSolutions errors and every suppression carries a written reason
