Feature: Consume a recorded platform-cdk release (US-0006, TASK-0013)

  Scenario: A new project consumes platform-cdk from the documented release SHA
    Given the README example stack and the recorded v0.1.0 SHA
    When Dev installs with `npm ci --ignore-scripts` and runs `cdk synth`
    Then synthesis succeeds offline with zero lifecycle scripts executed
