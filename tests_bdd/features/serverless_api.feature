Feature: ARM64 container Lambda, storage, and standard outputs (US-0003, TASK-0007)

  Scenario: Site bucket and ECR repository enforce secure defaults
    Given createSiteBucket and createApiRepository called with default options
    When Dev synthesizes the template
    Then the bucket blocks all public access, uses S3-managed encryption, and has an aws:SecureTransport deny policy
    And the repository scans on push, is retained, keeps at most 10 images, and allows lambda.amazonaws.com to pull
