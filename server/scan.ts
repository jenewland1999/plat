import { lstat, opendir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { CONFIG_DIR, DEFAULT_IGNORE, writeJsonAtomic, type MapConfig } from "./config.ts";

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

export interface ScanStatus {
  running: boolean;
  folders: number;
  files: number;
  /** Map-relative folder being read. */
  current: string;
  startedAt: number;
  error?: string;
  /** When the latest finished scan was made, if there is one. */
  scannedAt?: number;
}

const CACHE_DIR = path.join(CONFIG_DIR, "cache");
const cache = new Map<string, ScanResult>();
const jobs = new Map<string, { status: ScanStatus; promise: Promise<ScanResult> }>();

const cacheFile = (id: string) => path.join(CACHE_DIR, `${id}.json`);

/** The latest scan from memory or disk, without scanning. Survives server restarts. */
export async function cachedScan(config: MapConfig): Promise<ScanResult | undefined> {
  const hit = cache.get(config.id);
  if (hit) return hit;
  try {
    const data = JSON.parse(await readFile(cacheFile(config.id), "utf8")) as ScanResult;
    if (data.root !== config.root) return undefined;
    cache.set(config.id, data);
    return data;
  } catch {
    return undefined;
  }
}

export function scanStatus(id: string): ScanStatus | undefined {
  return jobs.get(id)?.status;
}

export async function forgetScan(id: string) {
  cache.delete(id);
  await rm(cacheFile(id), { force: true });
}

/** Starts a scan in the background, or joins the one already running. */
export function startScan(config: MapConfig): Promise<ScanResult> {
  const running = jobs.get(config.id);
  if (running?.status.running) return running.promise;
  const status: ScanStatus = {
    running: true,
    folders: 0,
    files: 0,
    current: "",
    startedAt: Date.now(),
  };
  const promise = walk(config, status).then(
    async (result) => {
      cache.set(config.id, result);
      status.running = false;
      status.scannedAt = result.scannedAt;
      await writeJsonAtomic(cacheFile(config.id), result, false).catch(() => undefined);
      return result;
    },
    (e: Error) => {
      status.running = false;
      status.error = e.message;
      throw e;
    },
  );
  promise.catch(() => undefined);
  jobs.set(config.id, { status, promise });
  return promise;
}

export async function scan(config: MapConfig, refresh = false): Promise<ScanResult> {
  if (!refresh) {
    const hit = await cachedScan(config);
    if (hit) return hit;
  }
  return startScan(config);
}

async function walk(config: MapConfig, status: ScanStatus): Promise<ScanResult> {
  const ignore = new Set([...DEFAULT_IGNORE, ...(config.ignore ?? [])]);
  const hidden = new Set(config.hidden ?? []);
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
      status.current = path.relative(config.root, dir);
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
        if (index === 0 && hidden.has(d.name)) continue;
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
      status.folders = folders.length - 1;
      status.files = files.length;
    });
    level = next;
  }
  return { root: config.root, scannedAt: Date.now(), folders, files, skipped };
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}
