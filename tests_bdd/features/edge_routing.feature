Feature: Optional custom domain and CloudFront HTTP API edge routing (US-0002, TASK-0004, TASK-0005, TASK-0006)

  Scenario: Default edge routing synthesizes OAC SPA rewrite and uncached API behaviors without a domain
    Given createEdgeRouting called with a site bucket, a live alias, and uncachedPathPatterns ["/api/*", "/healthz"] and no domainName
    When Ops asserts the template with Template.fromStack
    Then it contains SiteDistribution, SpaRewriteFunction, HttpApi, and ApiLambdaIntegration with CACHING_DISABLED behaviors for each uncached pattern
    And it contains zero AWS::CertificateManager::Certificate and zero AWS::Route53::RecordSet resources

  Scenario: Custom domain attaches ACM certificate and Route53 alias records
    Given createEdgeRouting called with domainName "movies.stephenmccray.com", hostedZoneName "stephenmccray.com", and hostedZoneId
    When Ops synthesizes the template
    Then the distribution aliases the domain with a DNS-validated or imported certificate
    And A and AAAA alias records target the distribution

  Scenario: Identity-service overrides and route throttles reproduce live logical IDs
    Given ids overrides distributionId "Distribution", integrationId "LambdaIntegration", explicitOacId "PortalOAC" and identity-service routeThrottles
    When Ops synthesizes the template
    Then logical IDs Distribution, LambdaIntegration, PortalOAC, HttpApi, and SpaRewriteFunction are present
    And the default AWS::ApiGatewayV2::Stage carries DefaultRouteSettings, RouteSettings, and a DependsOn entry for every throttled route
