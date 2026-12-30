import { useCallback, useEffect, useRef } from "react";
import { ZoomBar } from "@/components/zoom-bar";
import { isTyping } from "@/lib/hotkeys";
import { cn } from "cn";

type View = { k: number; x: number; y: number };

const PAD = 24;
const MAX_ZOOM = 4;

/**
 * Shows an image that you can pan and zoom, like the map. Drag to pan, scroll or pinch to
 * zoom, and double-click to zoom in. The image is sized to the zoom instead of scaled, so
 * SVGs stay sharp at every level.
 */
export function PanZoom({
  src,
  alt,
  className,
  onLoad,
  onError,
}: {
  src: string;
  alt: string;
  className?: string;
  onLoad?: () => void;
  onError?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const size = useRef({ w: 0, h: 0 });
  const view = useRef<View>({ k: 1, x: 0, y: 0 });
  const listeners = useRef(new Set<(k: number) => void>());
  /** Whether the view still shows the whole image, so resizes keep it fitted. */
  const fitted = useRef(true);

  const apply = useCallback(() => {
    const el = img.current;
    if (!el || !size.current.w) return;
    const { k, x, y } = view.current;
    el.style.width = `${size.current.w * k}px`;
    el.style.height = `${size.current.h * k}px`;
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.visibility = "visible";
    for (const l of listeners.current) l(k);
  }, []);

  const fitScale = useCallback(() => {
    const r = box.current!.getBoundingClientRect();
    const { w, h } = size.current;
    return Math.min((r.width - PAD * 2) / w, (r.height - PAD * 2) / h, 1);
  }, []);

  const zoomAt = useCallback(
    (k: number, cx?: number, cy?: number) => {
      const r = box.current!.getBoundingClientRect();
      const v = view.current;
      const min = Math.min(fitScale() / 2, 0.1);
      const next = Math.min(MAX_ZOOM, Math.max(min, k));
      fitted.current = false;
      const px = cx ?? r.width / 2;
      const py = cy ?? r.height / 2;
      view.current = {
        k: next,
        x: px - (px - v.x) * (next / v.k),
        y: py - (py - v.y) * (next / v.k),
      };
      apply();
    },
    [apply, fitScale],
  );

  const fit = useCallback(() => {
    if (!size.current.w) return;
    const r = box.current!.getBoundingClientRect();
    const k = fitScale();
    view.current = {
      k,
      x: (r.width - size.current.w * k) / 2,
      y: (r.height - size.current.h * k) / 2,
    };
    fitted.current = true;
    apply();
  }, [apply, fitScale]);

  // Pan with the pointer, zoom with the wheel or a pinch.
  useEffect(() => {
    const el = box.current!;
    let drag: { x: number; y: number; vx: number; vy: number; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest("[role=toolbar]")) return;
      drag = {
        x: e.clientX,
        y: e.clientY,
        vx: view.current.x,
        vy: view.current.y,
        id: e.pointerId,
      };
      el.setPointerCapture(e.pointerId);
      el.classList.add("cursor-grabbing");
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      fitted.current = false;
      view.current = {
        ...view.current,
        x: drag.vx + e.clientX - drag.x,
        y: drag.vy + e.clientY - drag.y,
      };
      apply();
    };
    const up = () => {
      drag = null;
      el.classList.remove("cursor-grabbing");
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const v = view.current;
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5) {
        view.current = { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
        fitted.current = false;
        apply();
        return;
      }
      zoomAt(
        v.k * Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0015)),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    };
    const dbl = (e: MouseEvent) => {
      if ((e.target as Element).closest("[role=toolbar]")) return;
      const r = el.getBoundingClientRect();
      zoomAt(view.current.k * (e.shiftKey ? 0.5 : 2), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", dbl);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", dbl);
    };
  }, [apply, zoomAt]);

  // The same zoom keys as the map. The preview dialog keeps the arrow keys for moving between files.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const k = view.current.k;
      const action =
        e.key === "+" || e.key === "="
          ? () => zoomAt(k * 1.25)
          : e.key === "-" || e.key === "_"
            ? () => zoomAt(k * 0.8)
            : e.key === "0"
              ? fit
              : e.key === "1"
                ? () => zoomAt(1)
                : undefined;
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [fit, zoomAt]);

  // Keep the drawing fitted while the window changes size, until the user pans or zooms.
  useEffect(() => {
    const ro = new ResizeObserver(() => fitted.current && fit());
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [fit]);

  const subscribe = useCallback((l: (k: number) => void) => {
    listeners.current.add(l);
    l(view.current.k);
    return () => void listeners.current.delete(l);
  }, []);

  return (
    <div
      ref={box}
      role="application"
      aria-label={`${alt}. Drag to pan, scroll to zoom.`}
      className={cn(
        "relative size-full cursor-grab touch-none overflow-hidden select-none",
        className,
      )}
    >
      <img
        ref={img}
        src={src}
        alt={alt}
        draggable={false}
        className="absolute top-0 left-0 max-w-none"
        style={{ visibility: "hidden" }}
        onLoad={(e) => {
          size.current = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight };
          fit();
          onLoad?.();
        }}
        onError={onError}
      />
      <ZoomBar
        position="s"
        insetLeft={0}
        insetRight={0}
        selectionTop={0}
        onZoomIn={() => zoomAt(view.current.k * 1.25)}
        onZoomOut={() => zoomAt(view.current.k * 0.8)}
        onFit={fit}
        onReset={() => zoomAt(1)}
        subscribe={subscribe}
      />
    </div>
  );
}
