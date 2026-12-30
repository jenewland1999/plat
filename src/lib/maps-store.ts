import { useSyncExternalStore } from "react";
import { api } from "./api";
import { assignColors } from "./palettes";
import type { MapConfig, MapListItem, ScanResult, ScanStatus } from "./types";

/** A map that is ready to show. */
export interface LoadedMap {
  config: MapConfig;
  scan: ScanResult;
  /** A newer scan that differs from the one shown, waiting for the person to apply it. */
  pending?: ScanResult;
}

interface State {
  maps: MapListItem[];
  ready: boolean;
  error: string;
  loaded: Record<string, LoadedMap>;
  /** Scans running in the background, by map. */
  jobs: Record<string, ScanStatus>;
  /** Maps whose first scan finished while another map was showing. */
  finished: string[];
}

let state: State = { maps: [], ready: false, error: "", loaded: {}, jobs: {}, finished: [] };
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useMaps(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const getMapsState = () => state;

/** Scans older than this refresh quietly in the background after loading. */
const STALE_MS = 5 * 60 * 1000;

/** A cheap fingerprint, so a refresh that found nothing new can be applied silently. */
function signature(s: ScanResult) {
  let size = 0;
  let newest = 0;
  for (const f of s.files) {
    size += f[1];
    if (f[3] > newest) newest = f[3];
  }
  for (const d of s.folders) if (d[2] > newest) newest = d[2];
  return `${s.folders.length}|${s.files.length}|${size}|${newest}`;
}

export async function refreshList() {
  try {
    const d = await api.maps();
    set({ maps: d.maps, ready: true });
    for (const m of d.maps) if (m.scanning && !state.jobs[m.id]) void follow(m.id);
    return d;
  } catch (e) {
    set({ error: (e as Error).message, ready: true });
    throw e;
  }
}

const loading = new Map<string, Promise<LoadedMap | undefined>>();

/**
 * Loads a map from the last scan when there is one. Otherwise starts a scan and resolves once
 * it finishes. Repeat calls share the same request.
 */
export function load(id: string): Promise<LoadedMap | undefined> {
  const have = state.loaded[id];
  if (have) return Promise.resolve(have);
  let p = loading.get(id);
  if (!p) {
    p = (async () => {
      const [config, cached] = await Promise.all([api.config(id), api.cachedScan(id)]);
      if (cached) {
        put(id, { config, scan: cached });
        void saveNewColors(id);
        if (Date.now() - cached.scannedAt > STALE_MS) void rescan(id, true);
        return state.loaded[id];
      }
      const scan = await rescan(id);
      if (!scan) return undefined;
      put(id, { config, scan });
      void saveNewColors(id);
      return state.loaded[id];
    })().finally(() => loading.delete(id));
    loading.set(id, p);
  }
  return p;
}

function put(id: string, value: LoadedMap) {
  set({ loaded: { ...state.loaded, [id]: value } });
}

/** Loads cached maps in the background, so switching to them is instant. */
export function warmUp(except: string) {
  for (const m of state.maps)
    if (m.id !== except && m.scannedAt) void load(m.id).catch(() => undefined);
}

/** Polls a running scan until it ends, and returns the result. */
async function follow(id: string): Promise<ScanResult | undefined> {
  for (;;) {
    const s = await api.scanStatus(id).catch(() => null);
    if (!s) break;
    set({ jobs: { ...state.jobs, [id]: s } });
    if (!s.running) break;
    await new Promise((r) => window.setTimeout(r, 200));
  }
  const status = state.jobs[id];
  const { [id]: _done, ...jobs } = state.jobs;
  set({ jobs });
  if (status?.error) throw new Error(status.error);
  return api.cachedScan(id).then((s) => s ?? undefined);
}

/**
 * Scans a map again. With `quiet`, a result that matches what is shown is applied silently and
 * a changed one waits as `pending` until the person applies it.
 */
export async function rescan(id: string, quiet = false): Promise<ScanResult | undefined> {
  const started = await api.startScan(id);
  if (started) set({ jobs: { ...state.jobs, [id]: started } });
  const scan = await follow(id);
  void refreshList().catch(() => undefined);
  const have = state.loaded[id];
  if (!scan || !have) return scan;
  if (quiet && signature(scan) !== signature(have.scan)) put(id, { ...have, pending: scan });
  else put(id, { config: have.config, scan });
  void saveNewColors(id);
  return scan;
}

/** The map's top-level folders, in the order the map shows them, without hidden ones. */
export function topFolders(config: MapConfig, scan: ScanResult) {
  const hidden = new Set(config.hidden ?? []);
  const names = scan.folders.filter((f) => f[1] === 0 && !hidden.has(f[0])).map((f) => f[0]);
  const known = Object.keys(config.areas ?? {}).filter((n) => names.includes(n));
  return [...known, ...names.filter((n) => !known.includes(n))];
}

/**
 * Gives a colour to each top-level folder that has none and saves it, so colours stay the same
 * when folders are added, renamed or reordered.
 */
async function saveNewColors(id: string) {
  const have = state.loaded[id];
  if (!have) return;
  const { config } = have;
  const fresh = assignColors(topFolders(config, have.scan), config.areas, config.palette);
  if (!Object.keys(fresh).length) return;
  const areas = { ...config.areas };
  for (const [n, color] of Object.entries(fresh)) areas[n] = { ...areas[n], color };
  try {
    updateConfig(await api.updateMap(id, { layout: { areas } }));
  } catch {
    // The colours shown are the same either way, so try again next time.
  }
}

export function applyPending(id: string) {
  const have = state.loaded[id];
  if (have?.pending) put(id, { config: have.config, scan: have.pending });
}

/** Starts the first scan of a map while another map stays on screen. */
export function prepare(id: string) {
  void load(id).then(
    (m) => m && set({ finished: [...state.finished.filter((x) => x !== id), id] }),
    () => undefined,
  );
}

export function dismissFinished(id: string) {
  set({ finished: state.finished.filter((x) => x !== id) });
}

export function updateConfig(config: MapConfig) {
  const have = state.loaded[config.id];
  if (have)
    put(config.id, {
      ...have,
      config,
    });
  set({
    maps: state.maps.map((m) =>
      m.id === config.id ? { ...m, title: config.title, icon: config.icon } : m,
    ),
  });
}

export function forget(id: string) {
  const { [id]: _gone, ...loaded } = state.loaded;
  set({
    loaded,
    maps: state.maps.filter((m) => m.id !== id),
    finished: state.finished.filter((x) => x !== id),
  });
}
