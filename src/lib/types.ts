export interface MapInfo {
  id: string;
  title: string;
  root: string;
}

export interface AreaConfig {
  description?: string;
  question?: string;
  hue?: number;
}

export interface GroupConfig {
  name: string;
  description?: string;
  memberDescription?: string;
  folders: string[];
  style?: "faded" | "normal";
  badge?: string;
}

export interface MapConfig extends MapInfo {
  areas?: Record<string, AreaConfig>;
  groups?: GroupConfig[];
  descriptions?: Record<string, string>;
  notes?: string[];
  web?: { kind: "onedrive"; base: string; exclude?: string[] };
}

/** [name, parentIndex, modifiedMs] */
export type FolderRow = [string, number, number];
/** [name, size, folderIndex, modifiedMs, flags] */
export type FileRow = [string, number, number, number, number];

export interface ScanResult {
  root: string;
  scannedAt: number;
  folders: FolderRow[];
  files: FileRow[];
  skipped: number;
}

export interface Flag {
  tags: string[];
  comment: string;
  kind: "file" | "folder";
  t: number;
}

export type Flags = Record<string, Flag>;

export interface ZipEntry {
  name: string;
  size: number;
  compressed: number;
  modified: number;
  dir: boolean;
  encrypted: boolean;
}
