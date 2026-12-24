import * as cdk from "aws-cdk-lib";
import type * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecrAssets from "aws-cdk-lib/aws-ecr-assets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import type { Construct } from "constructs";
import { cleanSsmPrefix, resolveStage, suppressNagRules } from "../core";
import { DEFAULT_DOCKER_ASSET_EXCLUDES, allowLambdaServicePull } from "./storage";

/** Build the image from a local Docker context (identity-service). */
export interface AssetCodeSource {
  readonly kind: "asset";
  readonly directory: string;
  /** Default `DEFAULT_DOCKER_ASSET_EXCLUDES`. */
  readonly exclude?: readonly string[];
}

/** Run an image CI already pushed to the service repository (movie-ranking-v2). */
export interface EcrCodeSource {
  readonly kind: "ecr";
  readonly repository: ecr.IRepository;
  /** Tag or `sha256:` digest. Default `latest`. */
  readonly tagOrDigest?: string;
}

export type ContainerCodeSource = AssetCodeSource | EcrCodeSource;

/** `logRetention` custom resource (identity-service) or an explicit log group (default). */
export type FunctionLogging =
  | { readonly kind: "retention"; readonly retention: logs.RetentionDays }
  | {
      readonly kind: "log-group";
      readonly retention?: logs.RetentionDays;
      /** Construct ID. Default `ApiLogGroup`. */
      readonly id?: string;
      /** Default `DESTROY`. */
      readonly removalPolicy?: cdk.RemovalPolicy;
    };

export interface ContainerFunctionProps {
  readonly serviceName: string;
  readonly stage?: string;
  /** Default `<serviceName>-api[-stage]` (identity-service: `identity-service-api-img`). */
  readonly functionName?: string;
  readonly code: ContainerCodeSource;
  /** Repository the function role may pull from. Default: the `ecr` code source's repository. */
  readonly repository?: ecr.IRepository;
  /** Default `{ kind: "log-group", retention: TWO_WEEKS }`. */
  readonly logging?: FunctionLogging;
  /** Default 512 MB. */
  readonly memorySize?: number;
  /** Default 30 seconds. */
  readonly timeout?: cdk.Duration;
  readonly reservedConcurrentExecutions?: number;
  /** Retain published versions on replacement (movie-ranking-v2: `true`). */
  readonly retainVersions?: boolean;
  readonly environment?: Record<string, string>;
  /** SSM prefix readable by the function (slashes trimmed). */
  readonly ssmParameterPrefix: string;
  /** Default `["ssm:GetParameter", "ssm:GetParametersByPath"]`. */
  readonly ssmActions?: readonly string[];
  /** Grant `ses:SendEmail` / `ses:SendRawEmail` on this account's SES identities. */
  readonly allowSesSend?: boolean;
  /**
   * Add the Lambda-service pull statement to `repository` after the function
   * (pair with `createApiRepository({ lambdaFunctionNamePattern: false })`).
   */
  readonly lambdaServicePullPattern?: string;
  /** Construct IDs. Defaults `ApiFunction` / `LiveAlias`. */
  readonly ids?: { readonly function?: string; readonly alias?: string };
}

export interface ContainerFunctionResult {
  readonly fn: lambda.DockerImageFunction;
  readonly liveAlias: lambda.Alias;
}

/** CDK's stack-singleton provider for `logRetention` (fixed construct ID). */
const LOG_RETENTION_PROVIDER_ID = "LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a";

const LAMBDA_ROLE_SUPPRESSIONS = [
  {
    id: "AwsSolutions-IAM4",
    reason: "AWSLambdaBasicExecutionRole only grants writing this function's own CloudWatch Logs.",
    appliesTo: ["Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"],
  },
  {
    id: "AwsSolutions-IAM5",
    reason: "X-Ray, ecr:GetAuthorizationToken and log retention cannot be resource-scoped; SSM and SES grants are prefix-scoped to this service.",
    appliesTo: ["Resource::*", { regex: "/^Resource::arn:aws:(ssm|ses):.*\\*$/" }],
  },
];

export const DEFAULT_SSM_ACTIONS: readonly string[] = ["ssm:GetParameter", "ssm:GetParametersByPath"];

function dockerCode(code: ContainerCodeSource): lambda.DockerImageCode {
  if (code.kind === "ecr") {
    return lambda.DockerImageCode.fromEcr(code.repository, { tagOrDigest: code.tagOrDigest?.trim() || "latest" });
  }
  return lambda.DockerImageCode.fromImageAsset(code.directory, {
    platform: ecrAssets.Platform.LINUX_ARM64,
    exclude: [...(code.exclude ?? DEFAULT_DOCKER_ASSET_EXCLUDES)],
  });
}

function loggingProps(scope: Construct, logging: FunctionLogging): Partial<lambda.FunctionProps> {
  if (logging.kind === "retention") return { logRetention: logging.retention };
  return {
    logGroup: new logs.LogGroup(scope, logging.id ?? "ApiLogGroup", {
      retention: logging.retention ?? logs.RetentionDays.TWO_WEEKS,
      removalPolicy: logging.removalPolicy ?? cdk.RemovalPolicy.DESTROY,
    }),
  };
}

/**
 * ARM64 container Lambda with active X-Ray tracing, no VPC, SSM (and optional
 * SES) grants, ECR pull, and a `live` alias on the current version. Statement
 * order matches both consumer stacks so their role policies stay identical.
 */
export function createContainerFunction(scope: Construct, props: ContainerFunctionProps): ContainerFunctionResult {
  const { nameSuffix } = resolveStage(props.stage);
  const stack = cdk.Stack.of(scope);
  const fn = new lambda.DockerImageFunction(scope, props.ids?.function ?? "ApiFunction", {
    functionName: props.functionName ?? `${props.serviceName}-api${nameSuffix}`,
    architecture: lambda.Architecture.ARM_64,
    memorySize: props.memorySize ?? 512,
    timeout: props.timeout ?? cdk.Duration.seconds(30),
    tracing: lambda.Tracing.ACTIVE,
    ...loggingProps(scope, props.logging ?? { kind: "log-group" }),
    ...(props.reservedConcurrentExecutions !== undefined
      ? { reservedConcurrentExecutions: props.reservedConcurrentExecutions }
      : {}),
    ...(props.retainVersions ? { currentVersionOptions: { removalPolicy: cdk.RemovalPolicy.RETAIN } } : {}),
    code: dockerCode(props.code),
    environment: props.environment,
  });
  fn.addToRolePolicy(
    new iam.PolicyStatement({
      actions: [...(props.ssmActions ?? DEFAULT_SSM_ACTIONS)],
      resources: [`arn:aws:ssm:${stack.region}:${stack.account}:parameter/${cleanSsmPrefix(props.ssmParameterPrefix)}/*`],
    }),
  );
  if (props.allowSesSend) {
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ses:SendEmail", "ses:SendRawEmail"],
        resources: [`arn:aws:ses:${stack.region}:${stack.account}:identity/*`],
      }),
    );
  }
  const repository = props.repository ?? (props.code.kind === "ecr" ? props.code.repository : undefined);
  repository?.grantPull(fn);
  if (props.lambdaServicePullPattern) {
    if (!repository) throw new Error("lambdaServicePullPattern requires a repository");
    allowLambdaServicePull(repository, props.lambdaServicePullPattern);
  }
  suppressNagRules(fn.role ?? fn, LAMBDA_ROLE_SUPPRESSIONS);
  const logRetentionProvider = stack.node.tryFindChild(LOG_RETENTION_PROVIDER_ID);
  if (logRetentionProvider) suppressNagRules(logRetentionProvider, LAMBDA_ROLE_SUPPRESSIONS);
  const liveAlias = new lambda.Alias(scope, props.ids?.alias ?? "LiveAlias", {
    aliasName: "live",
    version: fn.currentVersion,
  });
  return { fn, liveAlias };
}
