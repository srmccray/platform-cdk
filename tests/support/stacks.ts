/**
 * Consumer-shaped building blocks built only from public APIs, so parity tests
 * can reproduce the logical IDs referenced by the live templates.
 */
import type * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as s3 from "aws-cdk-lib/aws-s3";

export const TEST_CERT_ARN = "arn:aws:acm:us-east-1:123456789012:certificate/test";

/** `ApiFunction` + `LiveAlias` with the consumers' construct IDs (logical IDs only matter). */
export function liveAlias(stack: cdk.Stack): lambda.Alias {
  const fn = new lambda.Function(stack, "ApiFunction", {
    runtime: lambda.Runtime.NODEJS_22_X,
    handler: "index.handler",
    code: lambda.Code.fromInline("exports.handler = async () => {};"),
  });
  return new lambda.Alias(stack, "LiveAlias", { aliasName: "live", version: fn.currentVersion });
}

export function siteBucket(stack: cdk.Stack, id = "SiteBucket"): s3.Bucket {
  return new s3.Bucket(stack, id);
}
