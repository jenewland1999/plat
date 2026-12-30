/** Colour themes for map areas. Each area keeps the colour it was given until someone changes it. */
export interface Palette {
  id: string;
  name: string;
  colors: string[];
}

const hsl = (h: number, s: number, l: number) => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** The hues areas used before themes existed. Rainbow keeps them, so old maps look the same. */
export const LEGACY_HUES = [215, 265, 190, 330, 150, 35, 95, 15, 300, 240, 170, 55];

export const PALETTES: Palette[] = [
  { id: "rainbow", name: "Rainbow", colors: LEGACY_HUES.map((h) => hsl(h, 65, 50)) },
  {
    id: "cool",
    name: "Cool blues",
    colors: [
      "#2563eb",
      "#0891b2",
      "#7c3aed",
      "#0d9488",
      "#4f46e5",
      "#0284c7",
      "#6366f1",
      "#14b8a6",
      "#3b82f6",
      "#06b6d4",
      "#8b5cf6",
      "#059669",
    ],
  },
  {
    id: "warm",
    name: "Warm",
    colors: [
      "#dc2626",
      "#ea580c",
      "#d97706",
      "#db2777",
      "#e11d48",
      "#f59e0b",
      "#c2410c",
      "#be185d",
      "#f97316",
      "#b45309",
      "#ef4444",
      "#ca8a04",
    ],
  },
  {
    id: "earth",
    name: "Earth",
    colors: [
      "#7c6f3f",
      "#5f7a4e",
      "#9a6b4b",
      "#4f6d7a",
      "#8a7f5c",
      "#6b8f71",
      "#a0785a",
      "#5c6b8a",
      "#86754d",
      "#7a8f5e",
      "#9c6f61",
      "#617a83",
    ],
  },
  {
    id: "contrast",
    name: "High contrast",
    colors: [
      "#0072b2",
      "#e69f00",
      "#009e73",
      "#cc79a7",
      "#d55e00",
      "#56b4e9",
      "#f0e442",
      "#000000",
      "#882255",
      "#44aa99",
      "#999933",
      "#aa4499",
    ],
  },
];

export const DEFAULT_PALETTE = "rainbow";

/** The colour an area had before colours were saved, worked out from its name. */
export function legacyColor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  return hsl(LEGACY_HUES[Math.abs(h) % LEGACY_HUES.length], 65, 50);
}

export function paletteById(id: string | undefined) {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

/** An area's colour: its saved colour, its old hue, or none yet. */
export function savedColor(area: { color?: string; hue?: number } | undefined) {
  if (area?.color) return area.color;
  if (area?.hue !== undefined) return hsl(area.hue, 65, 50);
  return undefined;
}

/**
 * Picks colours for areas that have none, in order, skipping colours already in use.
 * Areas that already have a colour keep it. Maps from before themes existed have no theme, so
 * their areas keep the colour they were already shown in.
 */
export function assignColors(
  names: string[],
  areas: Record<string, { color?: string; hue?: number }> | undefined,
  paletteId: string | undefined,
): Record<string, string> {
  if (paletteId === undefined)
    return Object.fromEntries(
      names.filter((n) => !savedColor(areas?.[n])).map((n) => [n, legacyColor(n)]),
    );
  const colors = paletteById(paletteId).colors;
  const used = new Set(names.map((n) => savedColor(areas?.[n])?.toLowerCase()).filter(Boolean));
  const out: Record<string, string> = {};
  let next = 0;
  for (const n of names) {
    if (savedColor(areas?.[n])) continue;
    const free = colors.find((c) => !used.has(c.toLowerCase()));
    const c = free ?? colors[next++ % colors.length];
    used.add(c.toLowerCase());
    out[n] = c;
  }
  return out;
}
