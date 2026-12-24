/** Parses the parity table in docs/explanation/cdk-extraction-and-logical-id-map.md (section 1). */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const LOGICAL_ID_MAP_DOC = join(__dirname, "..", "..", "docs", "explanation", "cdk-extraction-and-logical-id-map.md");

export interface ParityRow {
  readonly label: string;
  readonly kind: "resource" | "output";
  /** Construct ID (a path segment of the logical ID) or output key per consumer; undefined for implicit rows. */
  readonly identity?: string;
  readonly movie?: string;
}

const code = (cell: string) => /`([A-Za-z][A-Za-z0-9]*)`/.exec(cell)?.[1];

export function parityRows(markdown = readFileSync(LOGICAL_ID_MAP_DOC, "utf8")): ParityRow[] {
  const section = markdown.split(/^## 1\. /m)[1]?.split(/^## /m)[0] ?? "";
  return section
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.startsWith("|---"))
    .slice(1)
    .map((line) => {
      const [label, identity, movie] = line.split("|").slice(1, 4).map((c) => c.trim());
      return { label, kind: /Output Key$/.test(label) ? "output" : "resource", identity: code(identity), movie: code(movie) };
    });
}
