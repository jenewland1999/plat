export type SizeMode = "short" | "exact";
export type DateMode = "relative" | "absolute";

export function formatSize(bytes: number, mode: SizeMode = "short"): string {
  if (mode === "exact") return `${Math.round(bytes).toLocaleString("en-GB")} bytes`;
  if (!bytes) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let k = 0;
  let b = bytes;
  while (b >= 1024 && k < u.length - 1) {
    b /= 1024;
    k++;
  }
  return `${k === 0 ? b : b < 10 ? b.toFixed(1) : Math.round(b)} ${u[k]}`;
}

const abs = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const absDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const rel = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });

export function formatAbsolute(ms: number, withTime = true) {
  if (!ms) return "";
  return (withTime ? abs : absDate).format(new Date(ms));
}

export function formatRelative(ms: number, now = Date.now()) {
  if (!ms) return "";
  const s = (ms - now) / 1000;
  const a = Math.abs(s);
  if (a < 45) return "just now";
  if (a < 2700) return rel.format(Math.round(s / 60), "minute");
  if (a < 79200) return rel.format(Math.round(s / 3600), "hour");
  if (a < 26 * 86400) return rel.format(Math.round(s / 86400), "day");
  if (a < 320 * 86400) return rel.format(Math.round(s / (30.44 * 86400)), "month");
  return rel.format(Math.round(s / (365.25 * 86400)), "year");
}

export function formatDate(ms: number, mode: DateMode) {
  return mode === "relative" ? formatRelative(ms) : formatAbsolute(ms);
}

export function plural(n: number, word: string) {
  return `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;
}
