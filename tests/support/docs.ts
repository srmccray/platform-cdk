import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import * as ts from "typescript";

export const REPO_ROOT = join(__dirname, "..", "..");
const DOCS = join(REPO_ROOT, "docs");

/** Markdown files agents read: README.md plus docs/ outside docs/project (the PMaC graph). */
export function consumerMarkdownFiles(): string[] {
  const files = [join(REPO_ROOT, "README.md")];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (path !== join(DOCS, "project") && !name.startsWith(".")) walk(path);
      } else if (name.endsWith(".md")) {
        files.push(path);
      }
    }
  };
  walk(DOCS);
  return files.sort();
}

/** Drop fenced code blocks and inline code spans so example text is never read as a link. */
function proseOnly(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
}

/** Relative link targets in `file` that do not exist on disk (external and in-page links skipped). */
export function brokenRelativeLinks(file: string): string[] {
  const broken: string[] = [];
  for (const match of proseOnly(readFileSync(file, "utf8")).matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
    const path = resolve(dirname(file), decodeURIComponent(target.split("#")[0]));
    if (!existsSync(path)) broken.push(`${relative(REPO_ROOT, file)} -> ${target}`);
  }
  return broken;
}

/** Every symbol exported from the public frontdoor src/index.ts, values and types. */
export function exportedSymbols(): string[] {
  const entry = join(REPO_ROOT, "src", "index.ts");
  const config = ts.readConfigFile(join(REPO_ROOT, "tsconfig.json"), ts.sys.readFile).config;
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, REPO_ROOT);
  const program = ts.createProgram([entry], { ...options, noEmit: true });
  const checker = program.getTypeChecker();
  const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(entry)!);
  if (!moduleSymbol) throw new Error("src/index.ts has no module symbol");
  return checker.getExportsOfModule(moduleSymbol).map((s) => s.name).sort();
}

/** Identifiers that appear inside inline code spans of a Markdown document. */
export function codeSpanIdentifiers(markdown: string): Set<string> {
  const ids = new Set<string>();
  for (const span of markdown.matchAll(/`([^`\n]+)`/g)) {
    for (const word of span[1].matchAll(/[A-Za-z_$][\w$]*/g)) ids.add(word[0]);
  }
  return ids;
}

export interface CompiledExample {
  readonly file: string;
  readonly name: string;
  readonly source: string;
}

/** Fenced blocks opened with ```` ```ts compiled-example:<name> ```` (the info string stays invisible when rendered). */
export function compiledExamples(files = consumerMarkdownFiles()): CompiledExample[] {
  const examples: CompiledExample[] = [];
  const pattern = /^```ts compiled-example:([\w-]+)\n([\s\S]*?)^```$/gm;
  for (const file of files) {
    for (const match of readFileSync(file, "utf8").matchAll(pattern)) {
      examples.push({ file: relative(REPO_ROOT, file), name: match[1], source: match[2] });
    }
  }
  return examples;
}
