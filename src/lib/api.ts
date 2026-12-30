import type {
  Flags,
  MapConfig,
  MapIcon,
  MapLayout,
  MapListItem,
  NewItems,
  ScanResult,
  ScanStatus,
  ZipEntry,
} from "./types";

async function json<T>(r: Response): Promise<T> {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${r.status})`);
  return data as T;
}

const base = (id: string) => `/api/maps/${encodeURIComponent(id)}`;

export const api = {
  maps: () =>
    fetch("/api/maps").then((r) => json<{ maps: MapListItem[]; current: string | null }>(r)),
  updateMap: (
    id: string,
    patch: {
      title?: string;
      icon?: MapIcon | null;
      description?: { path: string; text: string };
      layout?: Partial<MapLayout>;
    },
  ) =>
    fetch(base(id), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }).then((r) => json<MapConfig>(r)),
  removeMap: (id: string) =>
    fetch(base(id), { method: "DELETE" }).then((r) => json<{ ok: true }>(r)),
  uploadIcon: (id: string, file: File) =>
    fetch(`${base(id)}/icon`, {
      method: "POST",
      headers: { "content-type": file.type },
      body: file,
    }).then((r) => json<MapConfig>(r)),
  pickFolder: () =>
    fetch("/api/pick-folder", { method: "POST" }).then((r) => json<{ path: string | null }>(r)),
  cachedScan: (id: string) =>
    fetch(`${base(id)}/scan?cached=1`).then((r) => json<ScanResult | null>(r)),
  startScan: (id: string) =>
    fetch(`${base(id)}/scan`, { method: "POST" }).then((r) => json<ScanStatus | null>(r)),
  scanStatus: (id: string) =>
    fetch(`${base(id)}/scan-status`).then((r) => json<ScanStatus | null>(r)),
  addMap: (path: string, setup?: { title?: string; layout?: Partial<MapLayout> }) =>
    fetch("/api/maps", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path, ...setup }),
    }).then((r) => json<{ id: string }>(r)),
  inspectFolder: (path: string) =>
    fetch("/api/inspect-folder", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path }),
    }).then((r) =>
      json<{ root: string; title: string; existing: string | null; folders: string[] }>(r),
    ),
  config: (id: string) => fetch(base(id)).then((r) => json<MapConfig>(r)),
  scan: (id: string, refresh = false) =>
    fetch(`${base(id)}/scan${refresh ? "?refresh=1" : ""}`).then((r) => json<ScanResult>(r)),
  flags: (id: string) => fetch(`${base(id)}/flags`).then((r) => json<{ flags: Flags }>(r)),
  saveFlags: (id: string, flags: Flags) =>
    fetch(`${base(id)}/flags`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ flags }),
    }).then((r) => json<{ ok: true }>(r)),
  newItems: (id: string) => fetch(`${base(id)}/new`).then((r) => json<{ items: NewItems }>(r)),
  saveNewItems: (id: string, items: NewItems) =>
    fetch(`${base(id)}/new`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items }),
    }).then((r) => json<{ ok: true }>(r)),
  open: (id: string, path: string, reveal = false) =>
    fetch(`${base(id)}/open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path, reveal }),
    }).then((r) => json<{ ok: true }>(r)),
  zip: (id: string, path: string) =>
    fetch(`${base(id)}/zip?path=${encodeURIComponent(path)}`).then((r) =>
      json<{ entries: ZipEntry[]; truncated: boolean }>(r),
    ),
  text: (url: string) =>
    fetch(url).then((r) => json<{ text: string; truncated: boolean; size: number }>(r)),
  probe: (id: string, path: string) =>
    fetch(`${base(id)}/probe?path=${encodeURIComponent(path)}`).then((r) =>
      json<{ duration?: number; video?: string; audio?: string }>(r),
    ),
  sniff: (id: string, path: string) =>
    fetch(`${base(id)}/sniff?path=${encodeURIComponent(path)}`).then((r) =>
      json<{
        uti: string;
        unknownType: boolean;
        quickLook: boolean;
        online: boolean;
        text: boolean | null;
      }>(r),
    ),
};

export const urls = {
  icon: (id: string, v: number) => `${base(id)}/icon?v=${v}`,
  file: (id: string, path: string) => `${base(id)}/file?path=${encodeURIComponent(path)}`,
  text: (id: string, path: string) => `${base(id)}/text?path=${encodeURIComponent(path)}`,
  video: (id: string, path: string, mode?: "transcode", start?: number) =>
    `${base(id)}/video?path=${encodeURIComponent(path)}${mode ? `&mode=${mode}` : ""}${start ? `&start=${start}` : ""}`,
  thumb: (id: string, path: string) => `${base(id)}/thumb?path=${encodeURIComponent(path)}`,
  excalidraw: (id: string, path: string) =>
    `${base(id)}/excalidraw?path=${encodeURIComponent(path)}`,
  zipEntry: (id: string, path: string, entry: string) =>
    `${base(id)}/zip-entry?path=${encodeURIComponent(path)}&entry=${encodeURIComponent(entry)}`,
  officeFonts: (id: string, path: string, entry?: string) =>
    `${base(id)}/office-fonts?path=${encodeURIComponent(path)}${entry ? `&entry=${encodeURIComponent(entry)}` : ""}`,
};

function segs(p: string) {
  return p.split("/").map(encodeURIComponent).join("/");
}

export function webUrl(config: MapConfig, relPath: string, isFolder: boolean): string | undefined {
  const w = config.web;
  if (!w || w.kind !== "onedrive") return undefined;
  if ((w.exclude ?? []).includes(relPath.split("/")[0])) return undefined;
  if (isFolder) {
    const site = w.base.replace(/^https:\/\/[^/]+/, "");
    return `${w.base}/_layouts/15/onedrive.aspx?id=${encodeURIComponent(`${site}/Documents${relPath ? "/" + relPath : ""}`)}`;
  }
  return `${w.base}/Documents/${segs(relPath)}?web=1`;
}
