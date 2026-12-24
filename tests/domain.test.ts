import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as fc from "fast-check";
import { type CustomDomainInput, attachAliasRecords, relativeRecordName, resolveCustomDomain } from "../src";
import { assertResourcesMatch } from "./support/parity";
import { synth } from "./support/synth";

const CERT = "arn:aws:acm:us-east-1:123456789012:certificate/test";

/** A distribution wired the way both consumers wire domain helpers. */
function domainStack(distributionId: string, input: CustomDomainInput) {
  return (stack: cdk.Stack) => {
    const domain = resolveCustomDomain(stack, input);
    const distribution = new cloudfront.Distribution(stack, distributionId, {
      defaultBehavior: { origin: origins.S3BucketOrigin.withOriginAccessControl(new s3.Bucket(stack, "B")) },
      domainNames: domain.domainNames,
      certificate: domain.certificate,
    });
    attachAliasRecords(stack, distribution, input.domainName, domain.hostedZone);
    return domain;
  };
}

describe("custom domain helpers", () => {
  it("omitting domainName synthesizes no ACM or Route53 resources", () => {
    fc.assert(
      fc.property(
        fc.record(
          {
            hostedZoneName: fc.constantFrom("example.com", undefined),
            hostedZoneId: fc.constantFrom("Z0TESTZONE", undefined),
            certificateArn: fc.constantFrom(CERT, undefined),
          },
          { requiredKeys: [] },
        ),
        (input) => {
          const { template, result } = synth(domainStack("SiteDistribution", input));
          assert.deepEqual(result, {});
          template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
          template.resourceCountIs("AWS::Route53::RecordSet", 0);
        },
      ),
      { numRuns: 8 },
    );
  });

  it("imported certificate plus zone id gives A and AAAA alias records and no new certificate", () => {
    const input = { domainName: "movies.stephenmccray.com", hostedZoneName: "stephenmccray.com", hostedZoneId: "Z0TESTZONE", certificateArn: CERT };
    const { template } = synth(domainStack("SiteDistribution", input));
    template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    template.resourcePropertiesCountIs("AWS::Route53::RecordSet", { Type: "A" }, 1);
    template.resourcePropertiesCountIs("AWS::Route53::RecordSet", { Type: "AAAA" }, 1);
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: { Aliases: ["movies.stephenmccray.com"], ViewerCertificate: { AcmCertificateArn: CERT } },
    });
  });

  it("alias records match both live consumer stacks", () => {
    const cases = [
      { fixture: "MovieRankingV2Stack", dist: "SiteDistribution", domainName: "movies.stephenmccray.com" },
      { fixture: "IdentityServiceStack", dist: "Distribution", domainName: "auth.stephenmccray.com" },
    ] as const;
    for (const c of cases) {
      const { template } = synth(
        domainStack(c.dist, { domainName: c.domainName, hostedZoneName: "stephenmccray.com", hostedZoneId: "Z0TESTZONE", certificateArn: CERT }),
      );
      assertResourcesMatch(template, c.fixture, ["AliasARecord992FC16F", "AliasAaaaRecord5EB60F24"]);
    }
  });

  it("creates a DNS-validated certificate when only a zone is available", () => {
    const { template } = synth(
      domainStack("SiteDistribution", { domainName: "app.example.com", hostedZoneName: "example.com", hostedZoneId: "Z0TESTZONE" }),
    );
    template.hasResourceProperties("AWS::CertificateManager::Certificate", {
      DomainName: "app.example.com",
      ValidationMethod: "DNS",
    });
  });

  it("refuses to create a CloudFront certificate outside us-east-1", () => {
    const stack = new cdk.Stack(new cdk.App(), "Eu", { env: { account: "123456789012", region: "eu-west-1" } });
    assert.throws(
      () => resolveCustomDomain(stack, { domainName: "a.example.com", hostedZoneName: "example.com", hostedZoneId: "Z1" }),
      /us-east-1/,
    );
  });

  it("relativeRecordName strips exactly one trailing zone suffix", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/), fc.stringMatching(/^[a-z]{2,8}\.(com|dev)$/), (label, zone) => {
        assert.equal(relativeRecordName(`${label}.${zone}`, zone), label);
        assert.equal(relativeRecordName(`${label}.other.io`, zone), `${label}.other.io`);
      }),
    );
  });
});
