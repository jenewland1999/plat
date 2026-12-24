/**
 * Shortens a path to fit a width while keeping both ends readable.
 * Steps, applied from the middle outwards until it fits:
 *   1. abbreviate middle folders ("Quarterly Sales Reports" -> "QSR"),
 *   2. collapse abbreviated middle folders into a single "…",
 *   3. abbreviate the first folder,
 *   4. shorten the file name in its middle, keeping the extension.
 */
export function abbreviate(segment: string): string {
  const words = segment.split(/[\s_\-.&()]+/).filter(Boolean);
  if (words.length <= 1) return segment.length > 6 ? segment.slice(0, 4) + "…" : segment;
  return words
    .map((w) => (/^\d+$/.test(w) ? w : w[0].toUpperCase()))
    .join(/\d/.test(segment) ? " " : "");
}

function middleOut(n: number): number[] {
  // Indexes 1..n-2 ordered from the middle outwards.
  const mid = (n - 1) / 2;
  return Array.from({ length: Math.max(0, n - 2) }, (_, k) => k + 1).sort(
    (a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b,
  );
}

function shortenName(name: string, keep: number): string {
  if (name.length <= keep) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : "";
  const base = ext ? name.slice(0, dot) : name;
  const room = Math.max(2, keep - ext.length - 1);
  const head = Math.ceil(room * 0.6);
  return base.slice(0, head) + "…" + base.slice(base.length - (room - head)) + ext;
}

export function truncatePath(path: string, fits: (s: string) => boolean, sep = "/"): string {
  if (fits(path)) return path;
  const segs = path.split(sep);
  if (segs.length === 1) {
    for (let keep = path.length - 1; keep > 4; keep--) {
      const s = shortenName(path, keep);
      if (fits(s)) return s;
    }
    return shortenName(path, 4);
  }
  const parts: (string | null)[] = [...segs];
  const render = () => {
    const out: string[] = [];
    for (const p of parts) {
      if (p === null) {
        if (out[out.length - 1] !== "…") out.push("…");
      } else out.push(p);
    }
    return out.join(sep);
  };
  const order = middleOut(segs.length);
  for (const i of order) {
    parts[i] = abbreviate(segs[i]);
    if (fits(render())) return render();
  }
  for (const i of order) {
    parts[i] = null;
    if (fits(render())) return render();
  }
  parts[0] = abbreviate(segs[0]);
  if (fits(render())) return render();
  const last = segs[segs.length - 1];
  for (let keep = last.length - 1; keep > 4; keep--) {
    parts[parts.length - 1] = shortenName(last, keep);
    if (fits(render())) return render();
  }
  return render();
}

let ctx: CanvasRenderingContext2D | null = null;
export function measurer(font: string) {
  ctx ??= document.createElement("canvas").getContext("2d");
  const c = ctx!;
  return (s: string) => {
    c.font = font;
    return c.measureText(s).width;
  };
}
