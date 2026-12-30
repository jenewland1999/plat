import { useSyncExternalStore } from "react";
import type { DateMode, SizeMode } from "./format";

export type Theme = "system" | "light" | "dark";

export interface Settings {
  theme: Theme;
  dateMode: DateMode;
  sizeMode: SizeMode;
  legendOpen: boolean;
  /** How Markdown files preview: formatted, or the source text. */
  markdownMode: "rendered" | "raw";
  /** Whether the side panel shows its Subfolders and Files sections, or only their headings. */
  subfoldersOpen: boolean;
  filesOpen: boolean;
  /** The side panel's width in pixels. */
  panelWidth: number;
}

const KEY = "folder-map:settings";
const defaults: Settings = {
  theme: "system",
  dateMode: "relative",
  sizeMode: "short",
  legendOpen: false,
  markdownMode: "rendered",
  subfoldersOpen: true,
  filesOpen: true,
  panelWidth: 440,
};

let state: Settings = (() => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return defaults;
  }
})();
const listeners = new Set<() => void>();

export function setSettings(patch: Partial<Settings>) {
  state = { ...state, ...patch };
  localStorage.setItem(KEY, JSON.stringify(state));
  applyTheme();
  listeners.forEach((l) => l());
}

export function getSettings() {
  return state;
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

const media = window.matchMedia("(prefers-color-scheme: dark)");
export function applyTheme() {
  const dark = state.theme === "dark" || (state.theme === "system" && media.matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}
media.addEventListener("change", applyTheme);
applyTheme();

/** True while the page shows the dark theme. */
export function useIsDark() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      media.addEventListener("change", l);
      return () => {
        listeners.delete(l);
        media.removeEventListener("change", l);
      };
    },
    () => document.documentElement.classList.contains("dark"),
  );
}

export function cycleTheme() {
  const order: Theme[] = ["system", "light", "dark"];
  setSettings({ theme: order[(order.indexOf(state.theme) + 1) % order.length] });
}
