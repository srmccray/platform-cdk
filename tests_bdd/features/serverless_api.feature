Feature: ARM64 container Lambda, storage, and standard outputs (US-0003, TASK-0007, TASK-0008, TASK-0009)

  Scenario: Site bucket and ECR repository enforce secure defaults
    Given createSiteBucket and createApiRepository called with default options
    When Dev synthesizes the template
    Then the bucket blocks all public access, uses S3-managed encryption, and has an aws:SecureTransport deny policy
    And the repository scans on push, is retained, keeps at most 10 images, and allows lambda.amazonaws.com to pull

  Scenario: ARM64 container Lambda synthesizes from an image asset or an ECR tag behind a live alias
    Given createContainerFunction called once with an image-asset code source and once with an ECR repository tagOrDigest source
    When Dev asserts each template with Template.fromStack
    Then each AWS::Lambda::Function uses arm64, PackageType Image, active tracing, and no VpcConfig
    And an AWS::Lambda::Alias named "live" with logical ID LiveAlias points at the current version
    And the function role can read SSM parameters only under the configured prefix

  Scenario: Standard CfnOutputs satisfy the platform-ci deploy contract
    Given emitStandardOutputs called with default options
    When Dev synthesizes the template
    Then outputs SiteBucketName, DistributionId, LambdaFunctionName, EcrRepositoryUri, DomainUrl, CloudFrontUrl, and HttpApiEndpoint exist
    And legacy aliases PortalBucketName, CustomDomainUrl, and HttpApiUrl appear only when requested
