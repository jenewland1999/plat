import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { NewItems } from "./types";

/**
 * Items marked as new live on the server (in the Plat settings folder, under new), where agents can add them.
 * They reload when the window regains focus, so new marks show up without a page reload.
 */
export function useNewItems(mapId: string | null) {
  const [items, setItems] = useState<NewItems>({});
  const latest = useRef<NewItems>({});

  const load = useCallback(() => {
    if (!mapId) return;
    api
      .newItems(mapId)
      .then((d) => {
        latest.current = d.items ?? {};
        setItems(latest.current);
      })
      .catch(() => {});
  }, [mapId]);

  useEffect(() => {
    load();
    const onFocus = () => document.visibilityState === "visible" && load();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [load]);

  const save = useCallback(
    (next: NewItems) => {
      if (!mapId) return Promise.resolve();
      latest.current = next;
      setItems(next);
      return api.saveNewItems(mapId, next).then(() => undefined);
    },
    [mapId],
  );

  /** Marks keys as seen. A folder key also clears everything inside that folder. */
  const dismiss = useCallback(
    (keys: string[]) => {
      const next: NewItems = { ...latest.current };
      for (const k of keys) {
        delete next[k];
        if (k.startsWith("d:")) {
          const p = k.slice(2) + "/";
          for (const o of Object.keys(next)) if (o.slice(2).startsWith(p)) delete next[o];
        }
      }
      return save(next);
    },
    [save],
  );

  const clear = useCallback(() => save({}), [save]);

  return { items, dismiss, clear };
}
