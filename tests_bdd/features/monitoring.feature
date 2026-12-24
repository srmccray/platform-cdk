Feature: API monitoring alarms and SNS notifications (US-0004, TASK-0010)

  Scenario: ApiMonitoring synthesizes one topic and four not-breaching alarms
    Given ApiMonitoring constructed with serviceName "movie-ranking-v2", stage "prod", an API function, and an HTTP API
    When Ops asserts the template with Template.fromStack
    Then it contains 1 AWS::SNS::Topic named "movie-ranking-v2-alarms" and 4 AWS::CloudWatch::Alarm resources
    And every alarm uses a 5-minute period, TreatMissingData notBreaching, and the topic ARN as its alarm action

  Scenario: Alert email subscription is optional
    Given ApiMonitoring constructed once with alertEmail and once without
    When Ops synthesizes both templates
    Then the first contains exactly 1 email AWS::SNS::Subscription and the second contains 0

  Scenario: Identity-service names reproduce live monitoring resources
    Given ApiMonitoring constructed with id "Monitoring" and serviceName "identity-service"
    When Ops synthesizes the template
    Then topic name, alarm names, and logical IDs match identity-service/infra/lib/monitoring.ts exactly
