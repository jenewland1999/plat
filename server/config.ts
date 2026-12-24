import { mkdir, readdir, readFile, writeFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

export interface AreaConfig {
  description?: string;
  question?: string;
  hue?: number;
}

export interface GroupConfig {
  name: string;
  description?: string;
  /** Description shown for folders inside the group that have none of their own. */
  memberDescription?: string;
  folders: string[];
  /** "faded" groups are drawn dimmed and collapsed by default. */
  style?: "faded" | "normal";
  /** Short label shown on the group's node, such as "Leave these alone". */
  badge?: string;
}

export interface WebConfig {
  kind: "onedrive";
  /** Site URL, such as https://contoso-my.sharepoint.com/personal/jane_contoso_com */
  base: string;
  /** Top-level folders that are shortcuts to other libraries and have no web URL here. */
  exclude?: string[];
}

export interface MapConfig {
  id: string;
  title: string;
  root: string;
  ignore?: string[];
  areas?: Record<string, AreaConfig>;
  groups?: GroupConfig[];
  descriptions?: Record<string, string>;
  notes?: string[];
  web?: WebConfig;
}

export const CONFIG_DIR =
  process.env.FOLDER_MAP_HOME ?? path.join(homedir(), ".config", "folder-map");
const MAPS_DIR = path.join(CONFIG_DIR, "maps");
export const FLAGS_DIR = path.join(CONFIG_DIR, "flags");

export const DEFAULT_IGNORE = [
  ".DS_Store",
  ".localized",
  ".Trash",
  ".Spotlight-V100",
  ".fseventsd",
  ".git",
  "node_modules",
];

function slug(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "map"
  );
}

export async function writeJsonAtomic(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + "\n");
  await rename(tmp, file);
}

export async function listMaps(): Promise<MapConfig[]> {
  await mkdir(MAPS_DIR, { recursive: true });
  const out: MapConfig[] = [];
  for (const f of await readdir(MAPS_DIR)) {
    if (!f.endsWith(".json")) continue;
    try {
      const c = JSON.parse(await readFile(path.join(MAPS_DIR, f), "utf8")) as MapConfig;
      c.id = f.slice(0, -5);
      c.root = expandHome(c.root);
      out.push(c);
    } catch {
      // Skip unreadable configs.
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

export function expandHome(p: string) {
  return p.startsWith("~/") ? path.join(homedir(), p.slice(2)) : p;
}

export async function getMap(id: string): Promise<MapConfig | undefined> {
  return (await listMaps()).find((m) => m.id === id);
}

/** Find the map for a folder, or create a plain one. */
export async function ensureMapForPath(input: string): Promise<MapConfig> {
  const root = path.resolve(expandHome(input));
  const maps = await listMaps();
  const existing = maps.find((m) => path.resolve(m.root) === root);
  if (existing) return existing;
  let id = slug(path.basename(root));
  while (maps.some((m) => m.id === id)) id += "-2";
  const config: MapConfig = { id, title: path.basename(root) || root, root };
  await writeJsonAtomic(path.join(MAPS_DIR, `${id}.json`), { title: config.title, root });
  return config;
}

export async function resolveMapArg(arg: string | undefined): Promise<MapConfig | undefined> {
  if (!arg) return (await listMaps())[0];
  const byId = await getMap(arg);
  if (byId) return byId;
  return ensureMapForPath(arg);
}
