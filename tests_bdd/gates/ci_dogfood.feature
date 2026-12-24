Feature: platform-cdk CI dogfoods platform-ci (US-0005, TASK-0012)

  Scenario: platform-cdk CI dogfoods SHA-pinned platform-ci gates
    Given ci.yml calls srmccray/platform-ci composite actions pinned by 40-char SHA
    When a pull request runs CI
    Then supply-chain, dependency-audit, invariants, check:dist, npm test, and pytest gates all run and pass
