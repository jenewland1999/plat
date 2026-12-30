/**
 * Files built into the single executable, keyed by name. Empty when running from source,
 * where the same files are read from `dist` and `node_modules` instead.
 */
const files = new Map<string, string>();

export function registerEmbedded(entries: Record<string, string>) {
  for (const [key, file] of Object.entries(entries)) files.set(key, file);
}

/** The path of an embedded file, such as "dist/index.html" or "fonts-latin/Inter.woff2". */
export function embedded(key: string): string | undefined {
  return files.get(key);
}

export function hasEmbedded() {
  return files.size > 0;
}
