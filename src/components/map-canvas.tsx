import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useId,
  useRef,
} from "react";
import type { Model } from "@/lib/model";
import { formatSize, plural, type SizeMode } from "@/lib/format";
import { measurer } from "@/lib/truncate";

export const NODEW = 230;
export const NODEH = 42;
const NODER = 8;
const COLW = 290;
const ROWH = 54;
/** A folder with at least this many folded subfolders packs them into a grid inside a panel. */
const GRID_MIN = 9;
const GRID_COLW = NODEW + 30;
const PANEL_PAD = 12;
const PANEL_HEAD = 26;
const PANEL_GAP = 8;

interface Panel {
  x: number;
  y: number;
  w: number;
  h: number;
  parent: number;
  count: number;
}

export interface MapCanvasHandle {
  fit: () => void;
  zoomBy: (f: number) => void;
  /** Zooms to a scale, where 1 is 100%, around the centre of the view. */
  zoomTo: (k: number) => void;
  pan: (dx: number, dy: number) => void;
  centreOn: (i: number, withChildren?: boolean) => void;
  flash: (i: number) => void;
}

interface Props {
  model: Model;
  expanded: Uint8Array;
  version: number;
  selected: number;
  flagCount: Int32Array;
  selfFlagged: (i: number) => boolean;
  /** New items at or below each folder. */
  newCount: Int32Array;
  selfNew: (i: number) => boolean;
  sizeMode: SizeMode;
  insetLeft: number;
  insetRight: number;
  onActivate: (i: number, deep: boolean) => void;
  /** Bump `seq` to smoothly centre a node (and its children) after the next layout. */
  focus: { i: number; seq: number; children: boolean } | null;
  /** Where the view starts. Without it, the first paint fits the map. */
  initialView?: View;
  /** Called shortly after the view stops moving. */
  onViewChange?: (v: View) => void;
  /** Called on every frame the zoom scale may have changed. */
  onZoom?: (k: number) => void;
}

export interface View {
  x: number;
  y: number;
  k: number;
}

const measureName = measurer("600 13px 'Geist Variable', system-ui, sans-serif");
const fitCache = new Map<string, string>();
function fitText(s: string, max: number) {
  const key = max + "|" + s;
  const hit = fitCache.get(key);
  if (hit !== undefined) return hit;
  let out = s;
  if (measureName(s) > max) {
    let lo = 1;
    let hi = s.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (measureName(s.slice(0, mid) + "…") <= max) lo = mid;
      else hi = mid - 1;
    }
    out = s.slice(0, lo).trimEnd() + "…";
  }
  fitCache.set(key, out);
  return out;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export const MapCanvas = forwardRef<MapCanvasHandle, Props>(function MapCanvas(props, ref) {
  const {
    model: m,
    expanded,
    version,
    selected,
    flagCount,
    selfFlagged,
    newCount,
    selfNew,
    sizeMode,
    insetLeft,
    insetRight,
    onActivate,
    focus,
    initialView,
    onViewChange,
    onZoom,
  } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const clipId = useId();
  const worldRef = useRef<SVGGElement>(null);
  const view = useRef<View>({ x: 40, y: 300, k: 0.9 });
  const anim = useRef<number>(0);
  const flashRef = useRef<{ i: number; until: number }>({ i: -1, until: 0 });
  const onActivateRef = useRef(onActivate);
  onActivateRef.current = onActivate;
  const activateStable = useCallback(
    (i: number, deep: boolean) => onActivateRef.current(i, deep),
    [],
  );

  const layout = useMemo(() => {
    const X = new Float64Array(m.N);
    const Y = new Float64Array(m.N);
    const visible: number[] = [];
    /** Nodes inside a grid panel. They get no line of their own: the panel has one. */
    const packed = new Uint8Array(m.N);
    const panels: Panel[] = [];
    // The centre of the next row.
    let cursor = 0;
    const isOpen = (i: number) => !!expanded[i] && m.kids[i].length > 0;
    const rec = (i: number, d: number): number => {
      const ch = m.kids[i];
      let y: number;
      if (isOpen(i)) {
        const folded = ch.filter((c) => !isOpen(c));
        const grid = folded.length >= GRID_MIN ? folded : [];
        const ys: number[] = [];
        // Open subfolders keep their own line, so their branches never cross the grid.
        for (const c of grid.length ? ch.filter(isOpen) : ch) ys.push(rec(c, d + 1));
        if (grid.length) {
          const cols = Math.min(4, Math.max(2, Math.round(Math.sqrt(grid.length / 2))));
          const rows = Math.ceil(grid.length / cols);
          const top = cursor - ROWH / 2 + PANEL_GAP;
          const firstY = top + PANEL_HEAD + NODEH / 2;
          const x0 = (d + 1) * COLW;
          grid.forEach((c, k) => {
            X[c] = x0 + Math.floor(k / rows) * GRID_COLW;
            Y[c] = firstY + (k % rows) * ROWH;
            packed[c] = 1;
            visible.push(c);
          });
          const h = PANEL_HEAD + (rows - 1) * ROWH + NODEH + PANEL_PAD;
          panels.push({
            x: x0 - PANEL_PAD,
            y: top,
            w: (cols - 1) * GRID_COLW + NODEW + PANEL_PAD * 2,
            h,
            parent: i,
            count: grid.length,
          });
          ys.push(top + h / 2);
          cursor = top + h + PANEL_GAP + ROWH / 2;
        }
        y = (Math.min(...ys) + Math.max(...ys)) / 2;
      } else {
        y = cursor;
        cursor += ROWH;
      }
      X[i] = d * COLW;
      Y[i] = y;
      visible.push(i);
      return y;
    };
    rec(0, 0);
    return { X, Y, visible, packed, panels };
    // `version` changes whenever `expanded` is mutated in place.
  }, [m, version, expanded]);

  const onViewRef = useRef(onViewChange);
  onViewRef.current = onViewChange;
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;
  const viewTimer = useRef<number | undefined>(undefined);
  const apply = useCallback(() => {
    const v = view.current;
    worldRef.current?.setAttribute("transform", `translate(${v.x},${v.y}) scale(${v.k})`);
    onZoomRef.current?.(v.k);
    window.clearTimeout(viewTimer.current);
    viewTimer.current = window.setTimeout(() => onViewRef.current?.(view.current), 300);
  }, []);

  const animateTo = useCallback(
    (target: View, ms = 220) => {
      cancelAnimationFrame(anim.current);
      const from = { ...view.current };
      const t0 = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / ms);
        const e = ease(p);
        view.current = {
          x: from.x + (target.x - from.x) * e,
          y: from.y + (target.y - from.y) * e,
          k: from.k + (target.k - from.k) * e,
        };
        apply();
        if (p < 1) anim.current = requestAnimationFrame(step);
      };
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        view.current = target;
        apply();
      } else anim.current = requestAnimationFrame(step);
    },
    [apply],
  );

  const area = useCallback(() => {
    const r = svgRef.current!.getBoundingClientRect();
    const left = Math.min(insetLeft, r.width * 0.4);
    const right = Math.min(insetRight, r.width * 0.6);
    return { r, left, width: Math.max(200, r.width - left - right) };
  }, [insetLeft, insetRight]);

  const fit = useCallback(() => {
    const { X, Y, visible } = layout;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxX = 0;
    for (const i of visible) {
      minY = Math.min(minY, Y[i]);
      maxY = Math.max(maxY, Y[i]);
      maxX = Math.max(maxX, X[i]);
    }
    const { r, left, width } = area();
    const w = maxX + NODEW + 40;
    const h = maxY - minY + NODEH + 60;
    const k = Math.min(1, Math.max(0.05, Math.min(width / w, r.height / h)));
    animateTo({
      k,
      x: left + Math.max(20, (width - w * k) / 2),
      y: r.height / 2 - ((minY + maxY) / 2) * k,
    });
  }, [layout, area, animateTo]);

  const centreOn = useCallback(
    (i: number, withChildren = true) => {
      const { X, Y } = layout;
      const { r, left, width } = area();
      let k = view.current.k < 0.55 ? 0.85 : view.current.k;
      let minX = X[i];
      let maxX = X[i] + NODEW;
      let minY = Y[i];
      let maxY = Y[i];
      if (withChildren && expanded[i]) {
        for (const c of m.kids[i]) {
          maxX = Math.max(maxX, X[c] + NODEW);
          minY = Math.min(minY, Y[c]);
          maxY = Math.max(maxY, Y[c]);
        }
      }
      const bw = (maxX - minX) * k;
      if (bw > width - 40) k = Math.max(0.4, (width - 40) / (maxX - minX));
      const bh = (maxY - minY + NODEH) * k;
      const cy = bh > r.height - 40 ? Y[i] : (minY + maxY) / 2;
      animateTo({ k, x: left + width / 2 - ((minX + maxX) / 2) * k, y: r.height / 2 - cy * k });
    },
    [layout, area, animateTo, expanded, m],
  );

  const zoomTo = useCallback(
    (target: number) => {
      const { r } = area();
      const v = view.current;
      const k = Math.min(2.5, Math.max(0.05, target));
      const cx = r.width / 2;
      const cy = r.height / 2;
      animateTo({ k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) }, 140);
    },
    [area, animateTo],
  );

  useImperativeHandle(
    ref,
    () => ({
      fit,
      zoomBy: (f) => zoomTo(view.current.k * f),
      zoomTo: (target) => zoomTo(target),
      pan: (dx, dy) =>
        animateTo({ ...view.current, x: view.current.x + dx, y: view.current.y + dy }, 120),
      centreOn,
      flash: (i) => {
        flashRef.current = { i, until: Date.now() + 1600 };
        const g = svgRef.current?.querySelector(`[data-i="${i}"]`);
        g?.classList.add("flash");
        window.setTimeout(() => g?.classList.remove("flash"), 1600);
      },
    }),
    [fit, zoomTo, animateTo, centreOn],
  );

  const focusSeq = focus?.seq ?? 0;
  const centreRef = useRef(centreOn);
  centreRef.current = centreOn;
  useEffect(() => {
    if (focus && focus.i >= 0) centreRef.current(focus.i, focus.children);
    // Only react to new focus requests.
  }, [focusSeq]); // oxlint-disable-line react-hooks/exhaustive-deps

  // First paint: fit, but never smaller than readable. A map mounted while hidden has no size
  // yet, so it waits until it is shown.
  const first = useRef(true);
  const firstPaint = useRef(() => {});
  firstPaint.current = () => {
    if (!first.current) return;
    const { r, left } = area();
    if (!r.width || !r.height) return;
    first.current = false;
    if (initialView) {
      view.current = initialView;
      apply();
      return;
    }
    const { X, Y, visible } = layout;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const i of visible) {
      minY = Math.min(minY, Y[i]);
      maxY = Math.max(maxY, Y[i]);
    }
    const k = Math.max(0.6, Math.min(1, r.height / (maxY - minY + 120)));
    view.current = { k, x: left + 40 - X[0] * k, y: r.height / 2 - ((minY + maxY) / 2) * k };
    apply();
  };
  useEffect(() => {
    firstPaint.current();
    if (!first.current) return;
    const ro = new ResizeObserver(() => {
      firstPaint.current();
      if (!first.current) ro.disconnect();
    });
    ro.observe(svgRef.current!);
    return () => ro.disconnect();
  }, []);

  // Pan and zoom with pointer and wheel.
  useEffect(() => {
    const svg = svgRef.current!;
    let drag: { x: number; y: number; vx: number; vy: number; moved: boolean; id: number } | null =
      null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      cancelAnimationFrame(anim.current);
      drag = {
        x: e.clientX,
        y: e.clientY,
        vx: view.current.x,
        vy: view.current.y,
        moved: false,
        id: e.pointerId,
      };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) {
        drag.moved = true;
        svg.classList.add("cursor-grabbing");
        svg.setPointerCapture(drag.id);
      }
      if (drag.moved) {
        view.current = { ...view.current, x: drag.vx + dx, y: drag.vy + dy };
        apply();
      }
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      svg.classList.remove("cursor-grabbing");
      if (moved || e.type !== "pointerup") return;
      const g = (e.target as Element).closest?.("[data-i]");
      if (g) onActivateRef.current(Number(g.getAttribute("data-i")), e.altKey);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      const r = svg.getBoundingClientRect();
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const v = view.current;
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5) {
        view.current = { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
        apply();
        return;
      }
      const f = Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0015));
      const k = Math.min(2.5, Math.max(0.05, v.k * f));
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      view.current = { k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) };
      apply();
    };
    svg.addEventListener("pointerdown", down);
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up);
    svg.addEventListener("pointercancel", up);
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => {
      svg.removeEventListener("pointerdown", down);
      svg.removeEventListener("pointermove", move);
      svg.removeEventListener("pointerup", up);
      svg.removeEventListener("pointercancel", up);
      svg.removeEventListener("wheel", wheel);
    };
  }, [apply]);

  const { X, Y, visible, packed, panels } = layout;
  const edges: string[] = [];
  const fadedEdges: string[] = [];
  const edge = (x1: number, y1: number, x2: number, y2: number) => {
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1}C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  };
  for (const pn of panels)
    edges.push(edge(X[pn.parent] + NODEW, Y[pn.parent], pn.x, pn.y + pn.h / 2));
  for (const i of visible) {
    const p = m.parent[i];
    if (p < 0 || packed[i]) continue;
    const x1 = X[p] + NODEW;
    const y1 = Y[p];
    const x2 = X[i];
    const y2 = Y[i];
    (m.faded[i] ? fadedEdges : edges).push(edge(x1, y1, x2, y2));
  }

  return (
    <svg
      ref={svgRef}
      className="absolute inset-0 size-full cursor-grab touch-none select-none outline-none"
      role="application"
      aria-label="Folder map. Drag to pan, scroll to zoom."
      tabIndex={0}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width={NODEW} height={NODEH} rx={NODER} />
        </clipPath>
      </defs>
      <g ref={worldRef}>
        {panels.map((pn) => (
          <g key={`p${pn.parent}`} aria-hidden>
            <rect
              x={pn.x}
              y={pn.y}
              width={pn.w}
              height={pn.h}
              rx={14}
              className="fill-foreground/[0.025] stroke-border"
              strokeDasharray="4 4"
            />
            <text
              x={pn.x + PANEL_PAD + 2}
              y={pn.y + 17}
              className="fill-muted-foreground text-[11px] font-medium"
            >
              {plural(pn.count, "folder")}
            </text>
          </g>
        ))}
        <path d={edges.join("")} className="fill-none stroke-border" strokeWidth={1.5} />
        <path
          d={fadedEdges.join("")}
          className="fill-none stroke-border opacity-60"
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />
        {visible.map((i) => (
          <Node
            key={i}
            i={i}
            m={m}
            x={X[i]}
            y={Y[i]}
            expanded={!!expanded[i]}
            selected={i === selected}
            flags={flagCount[i]}
            self={selfFlagged(i)}
            fresh={newCount[i]}
            selfFresh={selfNew(i)}
            sizeMode={sizeMode}
            onKey={activateStable}
            clipId={clipId}
          />
        ))}
      </g>
    </svg>
  );
});

interface NodeProps {
  i: number;
  m: Model;
  x: number;
  y: number;
  expanded: boolean;
  selected: boolean;
  flags: number;
  self: boolean;
  /** New items at or below this folder. */
  fresh: number;
  /** This folder itself is new. */
  selfFresh: boolean;
  sizeMode: SizeMode;
  onKey: (i: number, deep: boolean) => void;
  /** Clips the colour bars to the box's rounded corners. */
  clipId: string;
}

const Node = memo(function Node({
  i,
  m,
  x,
  y,
  expanded,
  selected,
  flags,
  self,
  fresh,
  selfFresh,
  sizeMode,
  onKey,
  clipId,
}: NodeProps) {
  const hasKids = m.kids[i].length > 0;
  const group = !!m.isGroup[i];
  const faded = !!m.faded[i];
  const hue = m.hue[i];
  const accent = hue < 0 ? "var(--muted-foreground)" : `hsl(${hue} 65% 50%)`;
  const files = m.totFiles[i];
  const meta = group
    ? `${m.groupBadge[i] ? m.groupBadge[i] + " · " : ""}${plural(files, "file")}`
    : files === 0 && m.totFolders[i] === 0
      ? "Empty"
      : `${plural(files, "file")} · ${formatSize(m.totSize[i], sizeMode)}`;
  const wf = files
    ? Math.max(4, (NODEW - 8) * (Math.log(files + 1) / Math.log(m.maxAreaFiles + 1)))
    : 0;
  const maxName = NODEW - 27 - (hasKids ? 8 : 0) - (flags ? 34 : 0) - (fresh ? 34 : 0);
  const badgeX = NODEW - (hasKids ? 16 : 10);
  const flagW = flags ? String(flags).length * 7 + 18 : 0;
  return (
    <g
      data-i={i}
      transform={`translate(${x},${y - NODEH / 2})`}
      tabIndex={0}
      role="button"
      aria-label={`${m.name[i]}, ${meta}${hasKids ? (expanded ? ", expanded" : ", collapsed") : ""}${flags ? `, ${flags} flagged` : ""}${fresh ? `, ${fresh} new` : ""}`}
      aria-expanded={hasKids ? expanded : undefined}
      className={`node group cursor-pointer outline-none ${faded || group ? "opacity-55" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onKey(i, e.altKey);
        }
      }}
    >
      {fresh > 0 && (
        // A soft glow behind the box. Stronger when the folder itself is new.
        <rect
          aria-hidden
          x={-2}
          y={-2}
          width={NODEW + 4}
          height={NODEH + 4}
          rx={NODER + 2}
          className="fill-none stroke-sky-400 dark:stroke-sky-500"
          strokeWidth={selfFresh ? 6 : 4}
          opacity={selfFresh ? 0.75 : 0.45}
          style={{ filter: "blur(4px)" }}
        />
      )}
      <rect width={NODEW} height={NODEH} rx={NODER} className="fill-card" />
      <g clipPath={`url(#${clipId})`}>
        <rect width={5} height={NODEH} fill={accent} />
        {wf > 0 && <rect x={5} y={NODEH - 3} width={wf} height={3} fill={accent} opacity={0.35} />}
      </g>
      {/* The outline goes on top, so it stays even all the way round. */}
      <rect
        width={NODEW}
        height={NODEH}
        rx={NODER}
        className={`box fill-none transition-[stroke] duration-150 ${selected ? "stroke-primary" : self ? "stroke-amber-500" : selfFresh ? "stroke-sky-500" : "stroke-border group-hover:stroke-ring"} group-focus-visible:stroke-ring`}
        strokeWidth={selected ? 2.5 : self || selfFresh ? 2 : 1}
        strokeDasharray={faded || group ? "5 3" : undefined}
      />
      <text
        x={13}
        y={17}
        className={`fill-foreground text-[13px] font-semibold ${i === 0 ? "text-[14px]" : ""}`}
      >
        {fitText(m.name[i], maxName)}
      </text>
      <text
        x={13}
        y={32}
        className={`fill-muted-foreground text-[11px] ${files === 0 && !group ? "italic" : ""}`}
      >
        {meta}
      </text>
      {flags > 0 && (
        <text
          x={badgeX}
          y={17}
          textAnchor="end"
          className="fill-amber-600 text-[11px] font-bold dark:fill-amber-400"
        >
          ⚑ {flags}
        </text>
      )}
      {fresh > 0 && (
        <text
          x={badgeX - flagW}
          y={17}
          textAnchor="end"
          className="fill-sky-600 text-[11px] font-bold dark:fill-sky-400"
        >
          ✦ {fresh}
        </text>
      )}
      {hasKids && (
        <g transform={`translate(${NODEW},${NODEH / 2})`}>
          <circle r={9} className="fill-card stroke-muted-foreground/60" />
          <text y={4.5} textAnchor="middle" className="fill-foreground text-[13px] font-bold">
            {expanded ? "−" : "+"}
          </text>
        </g>
      )}
    </g>
  );
});
