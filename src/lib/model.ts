import { legacyColor, savedColor } from "./palettes";
import type { MapConfig, ScanResult } from "./types";

export interface Model {
  /** Folder nodes. Index 0 is the root. Parents always have lower indexes than children. */
  name: string[];
  parent: Int32Array;
  path: string[];
  desc: string[];
  mtime: Float64Array;
  kids: number[][];
  /** Virtual group nodes such as "Managed by Microsoft apps". */
  isGroup: Uint8Array;
  /** 1 when the node is inside a faded group. */
  faded: Uint8Array;
  /** Index of the top-level area each node belongs to (itself for areas). */
  area: Int32Array;
  /** Each folder's area colour, or an empty string for the root and groups. */
  color: string[];
  groupBadge: string[];
  /** Files directly in each folder. */
  fileIdx: number[][];
  totFiles: Float64Array;
  totSize: Float64Array;
  totFolders: Int32Array;
  maxAreaFiles: number;
  /** Files. */
  fName: string[];
  fNameL: string[];
  fSize: Float64Array;
  fFolder: Int32Array;
  fMtime: Float64Array;
  fOnline: Uint8Array;
  pathIdx: Map<string, number>;
  fileByKey: Map<string, number>;
  N: number;
}

export function fileKey(m: Model, j: number) {
  const p = m.path[m.fFolder[j]];
  return "f:" + (p ? p + "/" : "") + m.fName[j];
}

export function folderKey(m: Model, i: number) {
  return "d:" + m.path[i];
}

export function filePath(m: Model, j: number) {
  const p = m.path[m.fFolder[j]];
  return (p ? p + "/" : "") + m.fName[j];
}

export function buildModel(config: MapConfig, scan: ScanResult): Model {
  const sf = scan.folders;
  const sKids: number[][] = sf.map(() => []);
  for (let i = 1; i < sf.length; i++) sKids[sf[i][1]].push(i);
  const sPath: string[] = new Array(sf.length);
  sPath[0] = "";
  for (let i = 1; i < sf.length; i++) {
    const pp = sPath[sf[i][1]];
    sPath[i] = pp ? pp + "/" + sf[i][0] : sf[i][0];
  }

  // Root children: configured areas first, then other top-level folders, then groups.
  // Hidden folders are skipped by new scans, but an older scan may still include them.
  const hidden = new Set(config.hidden ?? []);
  const topByName = new Map(
    sKids[0].filter((i) => !hidden.has(sf[i][0])).map((i) => [sf[i][0], i] as const),
  );
  const grouped = new Set((config.groups ?? []).flatMap((g) => g.folders));
  const areaNames = Object.keys(config.areas ?? {});
  type Item = { scan?: number; group?: number };
  const rootItems: Item[] = [];
  for (const a of areaNames) {
    const s = topByName.get(a);
    if (s !== undefined && !grouped.has(a)) rootItems.push({ scan: s });
  }
  for (const s of topByName.values()) {
    const n = sf[s][0];
    if (!grouped.has(n) && !areaNames.includes(n)) rootItems.push({ scan: s });
  }
  (config.groups ?? []).forEach((g, gi) => {
    if (g.folders.some((f) => topByName.has(f))) rootItems.push({ group: gi });
  });

  const name: string[] = [];
  const parentArr: number[] = [];
  const path: string[] = [];
  const desc: string[] = [];
  const mtime: number[] = [];
  const isGroup: number[] = [];
  const faded: number[] = [];
  const groupBadge: string[] = [];
  const scanToModel = new Int32Array(sf.length).fill(-1);

  const add = (
    n: string,
    parent: number,
    p: string,
    d: string,
    mt: number,
    grp: boolean,
    fade: boolean,
    badge = "",
  ) => {
    name.push(n);
    parentArr.push(parent);
    path.push(p);
    desc.push(d);
    mtime.push(mt);
    isGroup.push(grp ? 1 : 0);
    faded.push(fade ? 1 : 0);
    groupBadge.push(badge);
    return name.length - 1;
  };

  add(config.title, -1, "", "", sf[0]?.[2] ?? 0, false, false);
  scanToModel[0] = 0;
  const queue: { item: Item; parent: number; fade: boolean; memberDesc: string }[] = rootItems.map(
    (item) => ({ item, parent: 0, fade: false, memberDesc: "" }),
  );
  for (let q = 0; q < queue.length; q++) {
    const { item, parent, fade, memberDesc } = queue[q];
    if (item.group !== undefined) {
      const g = config.groups![item.group];
      const gf = g.style === "faded";
      const idx = add(g.name, parent, "", g.description ?? "", 0, true, gf, g.badge ?? "");
      for (const f of g.folders) {
        const s = topByName.get(f);
        if (s !== undefined)
          queue.push({
            item: { scan: s },
            parent: idx,
            fade: gf,
            memberDesc: g.memberDescription ?? "",
          });
      }
      continue;
    }
    const s = item.scan!;
    const p = sPath[s];
    const top = p.split("/")[0];
    const d =
      config.descriptions?.[p] ??
      (p === top && !memberDesc ? config.areas?.[top]?.description : undefined) ??
      memberDesc;
    const idx = add(sf[s][0], parent, p, d ?? "", sf[s][2], false, fade);
    scanToModel[s] = idx;
    for (const c of sKids[s]) queue.push({ item: { scan: c }, parent: idx, fade, memberDesc });
  }

  const N = name.length;
  const parent = Int32Array.from(parentArr);
  const kids: number[][] = Array.from({ length: N }, () => []);
  for (let i = 1; i < N; i++) kids[parent[i]].push(i);

  const area = new Int32Array(N);
  const color: string[] = new Array(N).fill("");
  for (let i = 1; i < N; i++) {
    const p = parent[i];
    area[i] = p === 0 || isGroup[p] ? i : area[p];
    const an = name[area[i]];
    if (!isGroup[i]) color[i] = savedColor(config.areas?.[an]) ?? legacyColor(an);
  }

  const F = scan.files;
  const fName = F.map((f) => f[0]);
  const fNameL = fName.map((n) => n.toLowerCase());
  const fSize = Float64Array.from(F, (f) => f[1]);
  const fFolder = Int32Array.from(F, (f) => scanToModel[f[2]]);
  const fMtime = Float64Array.from(F, (f) => f[3]);
  const fOnline = Uint8Array.from(F, (f) => f[4] & 1);
  const fileIdx: number[][] = Array.from({ length: N }, () => []);
  const totFiles = new Float64Array(N);
  const totSize = new Float64Array(N);
  const totFolders = new Int32Array(N);
  for (let j = 0; j < F.length; j++) {
    const i = fFolder[j];
    if (i < 0) continue;
    fileIdx[i].push(j);
    totFiles[i]++;
    totSize[i] += fSize[j];
  }
  for (let i = N - 1; i > 0; i--) {
    const p = parent[i];
    totFiles[p] += totFiles[i];
    totSize[p] += totSize[i];
    totFolders[p] += 1 + totFolders[i];
  }
  let maxAreaFiles = 1;
  for (const c of kids[0]) if (!isGroup[c]) maxAreaFiles = Math.max(maxAreaFiles, totFiles[c]);

  const pathIdx = new Map<string, number>();
  for (let i = 1; i < N; i++) if (!isGroup[i]) pathIdx.set(path[i], i);
  const m: Model = {
    name,
    parent,
    path,
    desc,
    mtime: Float64Array.from(mtime),
    kids,
    isGroup: Uint8Array.from(isGroup),
    faded: Uint8Array.from(faded),
    area,
    color,
    groupBadge,
    fileIdx,
    totFiles,
    totSize,
    totFolders,
    maxAreaFiles,
    fName,
    fNameL,
    fSize,
    fFolder,
    fMtime,
    fOnline,
    pathIdx,
    fileByKey: new Map(),
    N,
  };
  for (let j = 0; j < F.length; j++) if (fFolder[j] >= 0) m.fileByKey.set(fileKey(m, j), j);
  return m;
}

export function ancestors(m: Model, i: number) {
  const out: number[] = [];
  for (let a = m.parent[i]; a >= 0; a = m.parent[a]) out.push(a);
  return out;
}

export function groupOf(m: Model, i: number) {
  for (let a = i; a > 0; a = m.parent[a]) if (m.isGroup[a]) return a;
  return -1;
}

export function extOf(n: string) {
  const k = n.lastIndexOf(".");
  return k > 0 ? n.slice(k + 1).toLowerCase() : "";
}
