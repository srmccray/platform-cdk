import * as cdk from "aws-cdk-lib";
import type * as ecr from "aws-cdk-lib/aws-ecr";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import type { Construct } from "constructs";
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
export type FunctionLogging = {
    readonly kind: "retention";
    readonly retention: logs.RetentionDays;
} | {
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
    readonly ids?: {
        readonly function?: string;
        readonly alias?: string;
    };
}
export interface ContainerFunctionResult {
    readonly fn: lambda.DockerImageFunction;
    readonly liveAlias: lambda.Alias;
}
export declare const DEFAULT_SSM_ACTIONS: readonly string[];
/**
 * ARM64 container Lambda with active X-Ray tracing, no VPC, SSM (and optional
 * SES) grants, ECR pull, and a `live` alias on the current version. Statement
 * order matches both consumer stacks so their role policies stay identical.
 */
export declare function createContainerFunction(scope: Construct, props: ContainerFunctionProps): ContainerFunctionResult;
