import type { Highlighter } from "shiki";

/** Shiki loads lazily, once, and only the languages that files actually use. */
let highlighter: Promise<{ hl: Highlighter; langs: Record<string, unknown> }> | undefined;

function load() {
  highlighter ??= import("shiki").then(async (s) => ({
    hl: await s.createHighlighter({
      themes: ["github-light", "github-dark"],
      langs: [],
      engine: s.createJavaScriptRegexEngine(),
    }),
    // Includes aliases such as "js", "ts" and "sh".
    langs: s.bundledLanguages as Record<string, unknown>,
  }));
  return highlighter;
}

const EXT_LANG: Record<string, string> = {
  md: "markdown",
  markdown: "markdown",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "tsx",
  jsx: "jsx",
  py: "python",
  rb: "ruby",
  rs: "rust",
  sh: "bash",
  zsh: "bash",
  ps1: "powershell",
  yml: "yaml",
  htm: "html",
  jmx: "xml",
  tf: "hcl",
  kt: "kotlin",
  cs: "csharp",
  jsonc: "jsonc",
  conf: "ini",
  cfg: "ini",
};

export function langForExt(ext: string) {
  return EXT_LANG[ext] ?? ext;
}

/** Highlights code as HTML with light and dark colours. Returns undefined for unknown languages or very large input. */
export async function highlight(code: string, lang: string): Promise<string | undefined> {
  if (!lang || code.length > 300_000) return undefined;
  const { hl, langs } = await load();
  const id = lang.toLowerCase();
  if (!(id in langs)) return undefined;
  if (!hl.getLoadedLanguages().includes(id))
    await hl.loadLanguage(id as Parameters<Highlighter["loadLanguage"]>[0]);
  return hl.codeToHtml(code, {
    lang: id,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: "light",
  });
}
