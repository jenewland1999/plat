import { mkdir, readdir, readFile, writeFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

export interface AreaConfig {
  description?: string;
  question?: string;
  /** Legacy colour as a hue. `color` replaces it. */
  hue?: number;
  /** The area's colour as a hex value, kept until someone changes it. */
  color?: string;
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
  /** Top-level folders left out of scans and the map. */
  hidden?: string[];
  /** The colour theme new areas take their colours from. */
  palette?: string;
}

/** The parts of a map's settings that the Map settings window edits. */
export interface MapLayout {
  areas: Record<string, AreaConfig>;
  groups: GroupConfig[];
  hidden: string[];
  palette: string;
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
  patch: {
    title?: string;
    icon?: MapIcon | null;
    description?: { path: string; text: string };
    layout?: Partial<MapLayout>;
  },
) {
  const raw = await readRaw(id);
  const layout = patch.layout;
  if (layout?.areas) raw.areas = layout.areas;
  if (layout?.groups) raw.groups = layout.groups;
  if (layout?.hidden) {
    if (layout.hidden.length) raw.hidden = layout.hidden;
    else delete raw.hidden;
  }
  if (layout?.palette) raw.palette = layout.palette;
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

const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
const folderName = (v: unknown) =>
  typeof v === "string" && v && !v.includes("/") && v !== "." && v !== ".." ? v : undefined;

/** Checks a layout sent by the app. Returns undefined when any part isn't valid. */
export function cleanLayout(input: unknown): Partial<MapLayout> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const b = input as Record<string, unknown>;
  const out: Partial<MapLayout> = {};
  if (b.areas !== undefined) {
    if (!b.areas || typeof b.areas !== "object") return undefined;
    const areas: Record<string, AreaConfig> = {};
    for (const [name, v] of Object.entries(b.areas as Record<string, unknown>)) {
      if (!folderName(name) || !v || typeof v !== "object") return undefined;
      const a = v as Record<string, unknown>;
      const color =
        typeof a.color === "string" && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : undefined;
      const area: AreaConfig = {};
      const description = text(a.description, 2000);
      const question = text(a.question, 200);
      if (description) area.description = description;
      if (question) area.question = question;
      if (color) area.color = color;
      else if (typeof a.hue === "number" && a.hue >= 0 && a.hue < 360) area.hue = a.hue;
      areas[name] = area;
    }
    out.areas = areas;
  }
  if (b.groups !== undefined) {
    if (!Array.isArray(b.groups)) return undefined;
    const groups: GroupConfig[] = [];
    for (const v of b.groups) {
      const g = v as Record<string, unknown>;
      const name = text(g?.name, 80);
      if (!name || !Array.isArray(g.folders)) return undefined;
      const folders = g.folders.map(folderName);
      if (folders.some((f) => !f)) return undefined;
      const group: GroupConfig = { name, folders: folders as string[] };
      const description = text(g.description, 2000);
      const memberDescription = text(g.memberDescription, 500);
      const badge = text(g.badge, 40);
      if (description) group.description = description;
      if (memberDescription) group.memberDescription = memberDescription;
      if (g.style === "faded" || g.style === "normal") group.style = g.style;
      if (badge) group.badge = badge;
      groups.push(group);
    }
    out.groups = groups;
  }
  if (b.hidden !== undefined) {
    if (!Array.isArray(b.hidden)) return undefined;
    const hidden = b.hidden.map(folderName);
    if (hidden.some((f) => !f)) return undefined;
    out.hidden = hidden as string[];
  }
  if (b.palette !== undefined) {
    const p = text(b.palette, 40);
    if (!p || !/^[a-z0-9-]+$/.test(p)) return undefined;
    out.palette = p;
  }
  return out;
}
