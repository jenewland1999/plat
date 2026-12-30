import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Flag, Flags } from "./types";

export const QUICK_RESPONSES = [
  "Duplicate file",
  "Name isn't right",
  "Make names consistent",
  "Delete this",
  "No longer relevant",
  "Wrong place, move it",
  "Merge or flatten this folder",
  "Move to Legacy",
  "Files missing",
  "Not sure what this is",
  "Check the contents",
  "Looks good, keep it",
];

export type FlagStatus = "loading" | "saved" | "saving" | "error";

/** Flags live on the server (in the Plat settings folder, under flags), with a local backup copy. */
export function useFlags(mapId: string | null) {
  const [flags, setFlagsState] = useState<Flags>({});
  const [status, setStatus] = useState<FlagStatus>("loading");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<Flags>({});

  useEffect(() => {
    if (!mapId) return;
    let live = true;
    setStatus("loading");
    api
      .flags(mapId)
      .then((d) => {
        if (!live) return;
        latest.current = d.flags ?? {};
        setFlagsState(latest.current);
        setStatus("saved");
      })
      .catch(() => live && setStatus("error"));
    return () => {
      live = false;
    };
  }, [mapId]);

  const persist = useCallback(
    (next: Flags) => {
      if (!mapId) return;
      latest.current = next;
      setFlagsState(next);
      setStatus("saving");
      try {
        localStorage.setItem(`plat:flags-backup:${mapId}`, JSON.stringify(next));
      } catch {
        // Backup is best effort.
      }
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        api
          .saveFlags(mapId, latest.current)
          .then(() => setStatus("saved"))
          .catch(() => setStatus("error"));
      }, 250);
    },
    [mapId],
  );

  const update = useCallback(
    (fn: (draft: Flags) => void) => {
      const draft: Flags = { ...latest.current };
      fn(draft);
      persist(draft);
    },
    [persist],
  );

  return { flags, status, update, replace: persist };
}

/** Applies responses and a comment to keys. When several are flagged at once, existing flags gain them. */
export function applyFlag(draft: Flags, keys: string[], tags: string[], comment: string) {
  const multi = keys.length > 1;
  for (const k of keys) {
    const old = draft[k];
    if (multi && old) {
      const merged: Flag = { ...old, tags: [...old.tags], t: Date.now() };
      for (const t of tags) if (!merged.tags.includes(t)) merged.tags.push(t);
      if (comment && !merged.comment.includes(comment))
        merged.comment = merged.comment ? merged.comment + "\n" + comment : comment;
      draft[k] = merged;
    } else {
      draft[k] = {
        tags: [...tags],
        comment,
        kind: k.startsWith("d:") ? "folder" : "file",
        t: Date.now(),
      };
    }
  }
}

export function flagsText(flags: Flags, title: string) {
  const keys = Object.keys(flags).sort((a, b) =>
    a.slice(2).toLowerCase().localeCompare(b.slice(2).toLowerCase()),
  );
  const out = [
    `${title} flags (${keys.length}), copied ${new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}`,
    "",
  ];
  keys.forEach((k, n) => {
    const f = flags[k];
    out.push(`${n + 1}. ${k.startsWith("d:") ? "Folder" : "File"}: ${title}/${k.slice(2)}`);
    if (f.tags.length) out.push(`   Responses: ${f.tags.join("; ")}`);
    if (f.comment) out.push(`   Comment: ${f.comment.replace(/\n/g, "\n            ")}`);
    if (!f.tags.length && !f.comment) out.push("   (flagged, no comment)");
  });
  return out.join("\n") + "\n";
}

/** Accepts exported JSON ({ "f:path": {...} } or { flags: {...} }). */
export function parseFlagsImport(text: string): Flags {
  const data = JSON.parse(text) as Flags | { flags: Flags };
  const flags = ("flags" in data && typeof data.flags === "object" ? data.flags : data) as Flags;
  const out: Flags = {};
  for (const [k, v] of Object.entries(flags)) {
    if (!/^[fd]:/.test(k) || typeof v !== "object" || !v) continue;
    out[k] = {
      tags: Array.isArray(v.tags) ? v.tags.map(String) : [],
      comment: String(v.comment ?? ""),
      kind: k.startsWith("d:") ? "folder" : "file",
      t: Number(v.t) || Date.now(),
    };
  }
  return out;
}
