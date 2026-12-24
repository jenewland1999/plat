import { lstat, opendir } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_IGNORE, type MapConfig } from "./config.ts";

/** Folder row: [name, parentIndex, modifiedMs]. Index 0 is the root. */
export type FolderRow = [string, number, number];
/** File row: [name, size, folderIndex, modifiedMs, flags]. Flag bit 1 = online-only (no local data). */
export type FileRow = [string, number, number, number, number];

export interface ScanResult {
  root: string;
  scannedAt: number;
  folders: FolderRow[];
  files: FileRow[];
  skipped: number;
}

const cache = new Map<string, ScanResult>();

export async function scan(config: MapConfig, refresh = false): Promise<ScanResult> {
  const hit = cache.get(config.id);
  if (hit && !refresh) return hit;
  const ignore = new Set([...DEFAULT_IGNORE, ...(config.ignore ?? [])]);
  const folders: FolderRow[] = [["", -1, 0]];
  const files: FileRow[] = [];
  let skipped = 0;
  const rootStat = await lstat(config.root);
  folders[0][2] = rootStat.mtimeMs;

  // Breadth-first so parents always get lower indexes than their children.
  let level: { dir: string; index: number }[] = [{ dir: config.root, index: 0 }];
  while (level.length) {
    const next: { dir: string; index: number }[] = [];
    await mapLimit(level, 16, async ({ dir, index }) => {
      let handle;
      try {
        handle = await opendir(dir);
      } catch {
        skipped++;
        return;
      }
      const entries = [];
      for await (const d of handle) entries.push(d);
      entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      for (const d of entries) {
        if (ignore.has(d.name) || d.isSymbolicLink()) continue;
        const full = path.join(dir, d.name);
        let st;
        try {
          st = await lstat(full);
        } catch {
          skipped++;
          continue;
        }
        if (st.isDirectory()) {
          if (d.name.endsWith(".app") || d.name.endsWith(".photoslibrary")) {
            files.push([d.name, 0, index, st.mtimeMs, 0]);
            continue;
          }
          folders.push([d.name, index, st.mtimeMs]);
          next.push({ dir: full, index: folders.length - 1 });
        } else if (st.isFile()) {
          // File Provider placeholders (online-only) report a size but no allocated blocks.
          const online = st.size > 0 && st.blocks === 0 ? 1 : 0;
          files.push([d.name, st.size, index, st.mtimeMs, online]);
        }
      }
    });
    level = next;
  }
  const result = { root: config.root, scannedAt: Date.now(), folders, files, skipped };
  cache.set(config.id, result);
  return result;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}
