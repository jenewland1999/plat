import { paletteById } from "./palettes";
import type { MapConfig, MapLayout } from "./types";

/** What a top-level folder is on the map: an area, a member of a group, or left out. */
export type Role = "area" | "hidden" | `group:${number}`;

export function layoutOf(config: MapConfig): MapLayout {
  return {
    areas: structuredClone(config.areas ?? {}),
    groups: structuredClone(config.groups ?? []),
    hidden: [...(config.hidden ?? [])],
    palette: config.palette ?? "",
  };
}

export function roleOf(layout: MapLayout, name: string): Role {
  if (layout.hidden.includes(name)) return "hidden";
  const g = layout.groups.findIndex((g) => g.folders.includes(name));
  return g < 0 ? "area" : `group:${g}`;
}

export function withRole(layout: MapLayout, name: string, role: Role): MapLayout {
  const groups = layout.groups.map((g) => ({
    ...g,
    folders: g.folders.filter((f) => f !== name),
  }));
  const hidden = layout.hidden.filter((f) => f !== name);
  if (role === "hidden") hidden.push(name);
  else if (role !== "area") groups[Number(role.slice(6))].folders.push(name);
  return { ...layout, groups, hidden };
}

/** Removes a group. Its folders become areas. */
export function withoutGroup(layout: MapLayout, index: number): MapLayout {
  return { ...layout, groups: layout.groups.filter((_, i) => i !== index) };
}

/** Gives every folder a colour from the theme, in order. */
export function recolored(layout: MapLayout, folders: string[], palette: string): MapLayout {
  const colors = paletteById(palette).colors;
  const areas = { ...layout.areas };
  folders.forEach((n, i) => {
    const { hue: _hue, ...rest } = areas[n] ?? {};
    areas[n] = { ...rest, color: colors[i % colors.length] };
  });
  return { ...layout, areas, palette };
}

/** The layout as the server should store it. */
export function toPatch(layout: MapLayout): Partial<MapLayout> {
  const { palette, ...rest } = layout;
  return palette ? layout : rest;
}

export function sameSet(a: string[], b: string[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Every top-level folder, hidden ones included, in the order the map shows them. */
export function allTopFolders(config: MapConfig, scanned: string[]) {
  const known = Object.keys(config.areas ?? {});
  const names = [...new Set([...scanned, ...(config.hidden ?? [])])];
  return [
    ...known.filter((n) => names.includes(n)),
    ...names.filter((n) => !known.includes(n)).sort((a, b) => a.localeCompare(b)),
  ];
}
