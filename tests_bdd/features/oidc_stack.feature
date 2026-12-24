Feature: Standalone GitHub OIDC bootstrap stack (US-0001, TASK-0003)

  Scenario: Standalone GitHubOidcRoleStack emits least-privilege deploy and preflight roles
    Given a GitHubOidcRoleStack synthesized with serviceName "movie-ranking-v2", githubRepo "srmccray/movie-ranking-v2", and stackNamePrefix "MovieRankingV2Stack"
    When Ops asserts the template with Template.fromStack
    Then both roles trust only token.actions.githubusercontent.com with aud "sts.amazonaws.com" and sub "repo:srmccray/movie-ranking-v2:*"
    And the deploy role grants exactly the resource-scoped S3, ECR, CloudFront, Lambda, SSM, CloudFormation, and cdk-* AssumeRole actions
    And the preflight role grants read-only iam:SimulatePrincipalPolicy
    And the stack emits DeployRoleArn and PreflightRoleArn outputs with zero iam:* or AdministratorAccess grants
