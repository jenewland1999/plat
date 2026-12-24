import type { Model } from "./model";

/** What each map remembers between visits and reloads: open folders and where the view is. */
export interface SavedView {
  open: string[];
  view?: { x: number; y: number; k: number };
}

const key = (id: string) => `folder-map:view:${id}`;

export function loadView(id: string): SavedView | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) ?? "null") as SavedView | null;
    return v && Array.isArray(v.open) ? v : undefined;
  } catch {
    return undefined;
  }
}

export function saveView(id: string, patch: Partial<SavedView>) {
  try {
    const next = { open: [], ...loadView(id), ...patch };
    localStorage.setItem(key(id), JSON.stringify(next));
  } catch {
    // Storage is best effort.
  }
}

/** A stable name for a node that survives rescans. Groups have no path. */
const nodeKey = (m: Model, i: number) => (m.isGroup[i] ? `g:${m.name[i]}` : m.path[i]);

export function openKeys(m: Model, e: Uint8Array) {
  const out: string[] = [];
  for (let i = 1; i < m.N; i++) if (e[i]) out.push(nodeKey(m, i));
  return out;
}

export function fromKeys(m: Model, keys: string[]) {
  const want = new Set(keys);
  const e = new Uint8Array(m.N);
  e[0] = 1;
  for (let i = 1; i < m.N; i++) if (want.has(nodeKey(m, i))) e[i] = 1;
  return e;
}
