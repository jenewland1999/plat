import { extOf } from "./model";

export type PreviewKind =
  | "pdf"
  | "image"
  | "video"
  | "audio"
  | "docx"
  | "xlsx"
  | "pptx"
  | "zip"
  | "csv"
  | "markdown"
  | "text"
  | "secret"
  | "email"
  | "excalidraw"
  | "quicklook";

const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp", "avif", "ico"]);
const VIDEO = new Set([
  "mp4",
  "m4v",
  "mov",
  "webm",
  "mkv",
  "avi",
  "wmv",
  "flv",
  "mpg",
  "mpeg",
  "3gp",
  "ts",
  "m2ts",
  "mts",
  "ogv",
]);
const AUDIO = new Set(["mp3", "m4a", "aac", "wav", "ogg", "opus", "flac"]);
const TEXT = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "jsonc",
  "xml",
  "log",
  "yaml",
  "yml",
  "toml",
  "ini",
  "conf",
  "cfg",
  "js",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "jsx",
  "css",
  "scss",
  "html",
  "htm",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "cs",
  "swift",
  "sh",
  "zsh",
  "bash",
  "ps1",
  "sql",
  "graphql",
  "vtt",
  "srt",
  "ics",
  "jmx",
  "properties",
  "gitignore",
  "editorconfig",
  "tf",
  "hcl",
  "bicep",
]);

export function isSecretName(name: string) {
  const n = name.toLowerCase();
  return n === ".env" || n.startsWith(".env.") || n.endsWith(".env");
}

export function previewKind(name: string): PreviewKind {
  if (isSecretName(name)) return "secret";
  const e = extOf(name);
  if (e === "pdf") return "pdf";
  if (IMAGE.has(e)) return "image";
  if (VIDEO.has(e)) return "video";
  if (AUDIO.has(e)) return "audio";
  if (e === "docx" || e === "docm" || e === "dotx") return "docx";
  if (e === "xlsx" || e === "xlsm") return "xlsx";
  if (e === "pptx" || e === "potx" || e === "ppsx") return "pptx";
  if (e === "zip") return "zip";
  if (e === "eml") return "email";
  if (e === "excalidraw") return "excalidraw";
  if (e === "csv" || e === "tsv") return "csv";
  if (e === "md" || e === "markdown" || e === "mdx") return "markdown";
  if (TEXT.has(e)) return "text";
  return "quicklook";
}

/** Video the browser can usually play straight from the file. */
export const NATIVE_VIDEO = new Set(["mp4", "m4v", "webm", "mov", "ogv"]);
