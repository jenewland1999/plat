export type IconNode = [tag: string, attrs: Record<string, string>][];

export type MapIcon =
  | { kind: "emoji"; value: string }
  | { kind: "lucide"; name: string; node: IconNode }
  | { kind: "image"; file: string; v: number };

export interface MapInfo {
  id: string;
  title: string;
  root: string;
  icon?: MapIcon;
}

export interface MapListItem extends MapInfo {
  scanning: boolean;
  scannedAt: number | null;
}

export interface ScanStatus {
  running: boolean;
  folders: number;
  files: number;
  current: string;
  startedAt: number;
  error?: string;
  scannedAt?: number;
}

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

/** An item marked as new, such as a file an agent has just filed. */
export interface NewItem {
  /** When it was marked, in ms. */
  t: number;
  /** A short reason, such as "Moved from Legacy". */
  note?: string;
}

/** Keyed like flags: "d:" + folder path or "f:" + file path. */
export type NewItems = Record<string, NewItem>;

export interface ZipEntry {
  name: string;
  size: number;
  compressed: number;
  modified: number;
  dir: boolean;
  encrypted: boolean;
}
