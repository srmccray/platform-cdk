Feature: GitHub OIDC deploy and preflight role factories (US-0001, TASK-0002)

  Scenario: Inline role factories preserve IdentityServiceStack logical IDs
    Given a stack that calls createGitHubDeployRole and createGitHubPreflightRole directly on the stack scope
    When Ops synthesizes the template
    Then the roles have logical IDs "GitHubActionsDeployRole" and "GitHubActionsPreflightRole" with no nested construct path prefix
