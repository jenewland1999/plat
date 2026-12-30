import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** Everything that differs between macOS, Windows and Linux lives here. */
export const IS_MAC = process.platform === "darwin";
export const IS_WINDOWS = process.platform === "win32";

const home = homedir();

function configDir() {
  if (process.env.PLAT_HOME) return process.env.PLAT_HOME;
  const base = IS_WINDOWS
    ? (process.env.APPDATA ?? path.join(home, "AppData", "Roaming"))
    : (process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"));
  const dir = path.join(base, "plat");
  // Plat was called folder-map before. Keep using its settings until they are moved.
  const legacy = path.join(home, ".config", "folder-map");
  if (!existsSync(dir) && existsSync(legacy)) return legacy;
  return dir;
}

function cacheDir() {
  if (IS_MAC) return path.join(home, "Library", "Caches", "plat");
  if (IS_WINDOWS)
    return path.join(
      process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
      "plat",
      "Cache",
    );
  return path.join(process.env.XDG_CACHE_HOME ?? path.join(home, ".cache"), "plat");
}

/** Maps, flags, new-item markers and icons. */
export const CONFIG_DIR = configDir();
/** Converted videos and Quick Look thumbnails. Safe to delete. */
export const CACHE_DIR = cacheDir();

/** Folders searched for installed fonts, so Office previews use the real faces. */
export function fontDirs(): string[] {
  if (IS_MAC)
    return [
      "/Applications/Microsoft Word.app/Contents/Resources/DFonts",
      "/Applications/Microsoft PowerPoint.app/Contents/Resources/DFonts",
      path.join(home, "Library/Group Containers/UBF8T346G9.Office/FontCache/4/CloudFonts"),
      path.join(home, "Library/Fonts"),
      "/Library/Fonts",
      "/System/Library/Fonts",
      "/System/Library/Fonts/Supplemental",
    ];
  if (IS_WINDOWS) {
    const windir = process.env.WINDIR ?? "C:\\Windows";
    const local = process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
    return [path.join(windir, "Fonts"), path.join(local, "Microsoft", "Windows", "Fonts")];
  }
  return [
    path.join(home, ".local", "share", "fonts"),
    path.join(home, ".fonts"),
    "/usr/local/share/fonts",
    "/usr/share/fonts",
  ];
}

function detached(cmd: string, args: string[], options: { verbatim?: boolean } = {}) {
  const p = spawn(cmd, args, {
    stdio: "ignore",
    detached: true,
    windowsVerbatimArguments: options.verbatim,
  });
  p.on("error", () => {});
  p.unref();
}

/** Opens a file or URL in its default app. */
export function openInApp(target: string) {
  if (IS_MAC) detached("open", [target]);
  else if (IS_WINDOWS) detached("cmd", ["/c", "start", '""', `"${target}"`], { verbatim: true });
  else detached("xdg-open", [target]);
}

/** Shows a file in the file manager: Finder, File Explorer, or the folder that holds it. */
export function reveal(target: string) {
  if (IS_MAC) detached("open", ["-R", target]);
  else if (IS_WINDOWS) detached("explorer.exe", [`/select,"${target}"`], { verbatim: true });
  else detached("xdg-open", [path.dirname(target)]);
}

function capture(cmd: string, args: string[]): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args);
    let out = "";
    let err = "";
    p.stdout.on("data", (d: Buffer) => (out += d.toString()));
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("error", () => resolve({ code: -1, out, err }));
    p.on("close", (code) => resolve({ code: code ?? -1, out, err }));
  });
}

/**
 * Cloud placeholders (online-only files) report a size but no allocated blocks.
 * Windows doesn't report blocks, so files there are never treated as online-only.
 */
export function isOnlineOnly(st: { size: number; blocks?: number }) {
  return !IS_WINDOWS && st.size > 0 && st.blocks === 0;
}

export class FolderPickerError extends Error {}

/**
 * Asks the system for a folder with its standard picker.
 * Returns null when the person cancels. Throws when no picker is available.
 */
export async function pickFolder(): Promise<string | null> {
  if (IS_MAC) {
    const r = await capture("osascript", [
      "-e",
      'POSIX path of (choose folder with prompt "Choose a folder to map")',
    ]);
    if (r.code === 0) return r.out.trim().replace(/\/$/, "") || null;
    if (/-128/.test(r.err)) return null;
    throw new FolderPickerError("Couldn't open the folder picker.");
  }
  if (IS_WINDOWS) {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$d = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$d.Description = 'Choose a folder to map'",
      "if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }",
    ].join("; ");
    const r = await capture("powershell.exe", ["-NoProfile", "-STA", "-Command", script]);
    if (r.code !== 0) throw new FolderPickerError("Couldn't open the folder picker.");
    return r.out.trim() || null;
  }
  for (const [cmd, args] of [
    ["zenity", ["--file-selection", "--directory", "--title=Choose a folder to map"]],
    ["kdialog", ["--getexistingdirectory", home]],
  ] as const) {
    const r = await capture(cmd, [...args]);
    if (r.code === -1) continue;
    return r.code === 0 ? r.out.trim() || null : null;
  }
  throw new FolderPickerError("No folder picker is installed. Type the folder path instead.");
}
