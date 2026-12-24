/**
 * Template normalization for golden-fixture parity (PRD-0005). Only values
 * that are content-addressed by build inputs (asset hashes) are rewritten;
 * everything that determines CloudFormation identity is preserved.
 */

export const ASSET_HASH = /[0-9a-f]{64}/g;
export const ASSET_HASH_PLACEHOLDER = "<asset-hash>";

/**
 * `<Function>CurrentVersion<8 hex path hash><32 hex content hash>`: CDK hashes
 * the function's properties (including an image-asset digest) into the
 * version's logical ID, so a different build legitimately yields a new
 * `AWS::Lambda::Version`. Versions are immutable and created per deploy, so
 * this is never a replacement of live infrastructure.
 */
export const VERSION_LOGICAL_ID = /^(.+CurrentVersion[0-9A-F]{8})[0-9a-f]{32}$/;
export const VERSION_PLACEHOLDER = "<content-hash>";

/** Deep-normalize asset hashes so content-addressed values compare equal. */
export function normalize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replace(ASSET_HASH, ASSET_HASH_PLACEHOLDER));
}

/** Map each content-hashed Lambda version ID to its stable placeholder; other IDs map to themselves. */
export function canonicalLogicalId(id: string): string {
  const match = VERSION_LOGICAL_ID.exec(id);
  return match ? `${match[1]}${VERSION_PLACEHOLDER}` : id;
}

export interface NormalizableTemplate {
  Resources: Record<string, Record<string, unknown>>;
  Outputs?: Record<string, unknown>;
}

/**
 * Normalize a whole template: asset hashes in values, content-hashed version
 * logical IDs (keys and every `Ref`/`Fn::GetAtt`/`DependsOn` reference), and
 * `Metadata`/`AWS::CDK::Metadata`. Idempotent; preserves the resource count.
 */
export function canonicalizeTemplate(template: NormalizableTemplate): NormalizableTemplate {
  const renames = new Map<string, string>();
  for (const id of Object.keys(template.Resources)) {
    const canonical = canonicalLogicalId(id);
    if (canonical !== id) renames.set(id, canonical);
  }
  let text = JSON.stringify(template);
  for (const [from, to] of renames) text = text.split(`"${from}"`).join(`"${to}"`);
  const parsed = normalize(JSON.parse(text)) as NormalizableTemplate;
  const resources: NormalizableTemplate["Resources"] = {};
  for (const [id, resource] of Object.entries(parsed.Resources)) {
    if (resource.Type === "AWS::CDK::Metadata") continue;
    const { Metadata: _metadata, ...rest } = resource;
    resources[id] = rest;
  }
  return { Resources: resources, Outputs: parsed.Outputs ?? {} };
}
