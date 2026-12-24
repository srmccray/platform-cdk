import { readFileSync } from "node:fs";
import { join } from "node:path";

export const README = join(__dirname, "..", "..", "README.md");

/** The TypeScript example between the `readme-example` markers in README.md. */
export function readmeExample(markdown = readFileSync(README, "utf8")): string {
  const block = /<!-- readme-example:start -->\s*```ts\n([\s\S]*?)```\s*<!-- readme-example:end -->/.exec(markdown);
  if (!block) throw new Error("README.md has no readme-example block");
  return block[1];
}
