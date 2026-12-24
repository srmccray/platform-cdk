/**
 * Shared kernel used by every platform-cdk bounded context.
 *
 * These helpers were duplicated inline in `identity-service` and
 * `movie-ranking-v2`; their output must stay byte-identical to the originals so
 * resource names (and therefore live CloudFormation resources) never change.
 */

export * from "./nag";

export const DEFAULT_STAGE = "prod";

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
export function resolveStage(stage?: string | null): ResolvedStage {
  const normalized =
    (stage || DEFAULT_STAGE).trim().toLowerCase() || DEFAULT_STAGE;
  return {
    stage: normalized,
    nameSuffix: normalized === DEFAULT_STAGE ? "" : `-${normalized}`,
  };
}

/**
 * Strip leading and trailing `/` from an SSM parameter prefix so it can be
 * embedded in `arn:aws:ssm:<region>:<account>:parameter/<prefix>/*`.
 */
export function cleanSsmPrefix(prefix: string): string {
  return prefix.replace(/^\/+|\/+$/g, "");
}

/**
 * A partial bag of logical-ID overrides keyed by the same names as the
 * defaults (ADR-0013). Only provided keys are overridden.
 */
export type LogicalIdOverrides<K extends string> = Partial<Record<K, string>>;

/**
 * Merge logical-ID overrides onto defaults, ignoring `undefined` and blank
 * values so callers can forward optional props verbatim.
 */
export function resolveLogicalIds<K extends string>(
  defaults: Readonly<Record<K, string>>,
  overrides?: LogicalIdOverrides<K>,
): Readonly<Record<K, string>> {
  const resolved = { ...defaults } as Record<K, string>;
  for (const key of Object.keys(overrides ?? {}) as K[]) {
    const value = overrides?.[key]?.trim();
    if (value) {
      resolved[key] = value;
    }
  }
  return Object.freeze(resolved);
}
