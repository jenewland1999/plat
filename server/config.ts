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

/** A lucide icon is stored as its drawing, so showing it needs no icon library. */
export type IconNode = [tag: string, attrs: Record<string, string>][];

export type MapIcon =
  | { kind: "emoji"; value: string }
  | { kind: "lucide"; name: string; node: IconNode }
  | { kind: "image"; file: string; v: number };

export interface MapConfig {
  id: string;
  title: string;
  root: string;
  icon?: MapIcon;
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
export const ICONS_DIR = path.join(CONFIG_DIR, "icons");
/** Removed map settings move here, so a removal can be undone by moving the file back. */
const REMOVED_DIR = path.join(CONFIG_DIR, "removed");
export const FLAGS_DIR = path.join(CONFIG_DIR, "flags");
/** Items marked as new, such as files an agent has just filed. One JSON file per map. */
export const NEW_DIR = path.join(CONFIG_DIR, "new");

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

export async function writeJsonAtomic(file: string, data: unknown, pretty = true) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, (pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data)) + "\n");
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

const SVG_TAGS = new Set(["path", "circle", "ellipse", "line", "polyline", "polygon", "rect"]);
const SVG_ATTRS = new Set([
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "x2",
  "y1",
  "y2",
  "width",
  "height",
  "points",
]);

/** Keeps only plain shape elements with geometry attributes. */
export function cleanIcon(input: unknown): MapIcon | undefined {
  if (!input || typeof input !== "object") return undefined;
  const i = input as Record<string, unknown>;
  if (i.kind === "emoji" && typeof i.value === "string" && i.value.length <= 16)
    return { kind: "emoji", value: i.value };
  if (i.kind === "lucide" && typeof i.name === "string" && Array.isArray(i.node)) {
    const node: IconNode = [];
    for (const el of i.node.slice(0, 40)) {
      if (!Array.isArray(el) || !SVG_TAGS.has(el[0]) || typeof el[1] !== "object" || !el[1])
        continue;
      const attrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(el[1] as Record<string, unknown>))
        if (SVG_ATTRS.has(k) && /^[0-9.,\s a-zA-Z-]{0,2000}$/.test(String(v))) attrs[k] = String(v);
      node.push([el[0], attrs]);
    }
    return { kind: "lucide", name: i.name.slice(0, 60), node };
  }
  return undefined;
}

async function readRaw(id: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path.join(MAPS_DIR, `${id}.json`), "utf8")) as Record<
    string,
    unknown
  >;
}

/**
 * Changes a map's name, icon or a folder's description, keeping the rest of its settings file as it is.
 * Descriptions are keyed by the folder's path from the map's root. Empty text removes one.
 */
export async function updateMap(
  id: string,
  patch: { title?: string; icon?: MapIcon | null; description?: { path: string; text: string } },
) {
  const raw = await readRaw(id);
  if (patch.title !== undefined) raw.title = patch.title;
  if (patch.icon === null) delete raw.icon;
  else if (patch.icon) raw.icon = patch.icon;
  if (patch.description) {
    const all = { ...(raw.descriptions as Record<string, string> | undefined) };
    if (patch.description.text) all[patch.description.path] = patch.description.text;
    else delete all[patch.description.path];
    raw.descriptions = Object.fromEntries(
      Object.entries(all).sort(([a], [b]) => a.localeCompare(b)),
    );
  }
  await writeJsonAtomic(path.join(MAPS_DIR, `${id}.json`), raw);
}

/** Takes a map off the list. Its flags stay, and its settings move to the removed folder. */
export async function removeMap(id: string) {
  await mkdir(REMOVED_DIR, { recursive: true });
  await rename(
    path.join(MAPS_DIR, `${id}.json`),
    path.join(REMOVED_DIR, `${id}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`),
  );
}
