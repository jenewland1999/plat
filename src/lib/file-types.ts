import { extOf } from "./model";

const HUES: Record<string, number> = {
  pdf: 0,
  doc: 215,
  docx: 215,
  rtf: 215,
  txt: 215,
  md: 215,
  pages: 215,
  xls: 140,
  xlsx: 140,
  xlsm: 140,
  csv: 140,
  tsv: 140,
  numbers: 140,
  ppt: 20,
  pptx: 20,
  potx: 20,
  key: 20,
  png: 280,
  jpg: 280,
  jpeg: 280,
  gif: 280,
  svg: 280,
  heic: 280,
  heif: 280,
  webp: 280,
  bmp: 280,
  avif: 280,
  tif: 280,
  tiff: 280,
  mp4: 330,
  mov: 330,
  m4v: 330,
  mkv: 330,
  webm: 330,
  avi: 330,
  wmv: 330,
  m4a: 330,
  mp3: 330,
  wav: 330,
  aac: 330,
  flac: 330,
  ogg: 330,
  opus: 330,
  vtt: 330,
  srt: 330,
  zip: 45,
  "7z": 45,
  rar: 45,
  gz: 45,
  tar: 45,
  eml: 190,
  msg: 190,
  ics: 190,
  vsdx: 250,
  drawio: 250,
  json: 100,
  html: 100,
  js: 100,
  ts: 100,
  css: 100,
  xml: 100,
  jmx: 100,
  yaml: 100,
  yml: 100,
  py: 100,
  sh: 100,
  sql: 100,
};

export function typeColour(ext: string) {
  const h = HUES[ext];
  return h === undefined ? "hsl(220 8% 55%)" : `hsl(${h} 60% 45%)`;
}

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
  | "text"
  | "secret"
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
  if (e === "csv" || e === "tsv") return "csv";
  if (TEXT.has(e)) return "text";
  return "quicklook";
}

/** Video the browser can usually play straight from the file. */
export const NATIVE_VIDEO = new Set(["mp4", "m4v", "webm", "mov", "ogv"]);
