/**
 * Shared kernel used by every platform-cdk bounded context.
 *
 * These helpers were duplicated inline in `identity-service` and
 * `movie-ranking-v2`; their output must stay byte-identical to the originals so
 * resource names (and therefore live CloudFormation resources) never change.
 */
export * from "./nag";
export declare const DEFAULT_STAGE = "prod";
export interface ResolvedStage {
    /** Normalized stage name (trimmed, lowercased, defaults to `prod`). */
    readonly stage: string;
    /** `""` for `prod`, otherwise `-<stage>`; appended to physical resource names. */
    readonly nameSuffix: string;
}
/**
 * Normalize a deployment stage exactly like both consumer stacks do:
 * `(stage || "prod").trim().toLowerCase() || "prod"`.
 */
export declare function resolveStage(stage?: string | null): ResolvedStage;
/**
 * Strip leading and trailing `/` from an SSM parameter prefix so it can be
 * embedded in `arn:aws:ssm:<region>:<account>:parameter/<prefix>/*`.
 */
export declare function cleanSsmPrefix(prefix: string): string;
/**
 * A partial bag of logical-ID overrides keyed by the same names as the
 * defaults (ADR-0013). Only provided keys are overridden.
 */
export type LogicalIdOverrides<K extends string> = Partial<Record<K, string>>;
/**
 * Merge logical-ID overrides onto defaults, ignoring `undefined` and blank
 * values so callers can forward optional props verbatim.
 */
export declare function resolveLogicalIds<K extends string>(defaults: Readonly<Record<K, string>>, overrides?: LogicalIdOverrides<K>): Readonly<Record<K, string>>;
