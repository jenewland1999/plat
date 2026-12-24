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

export interface MapCanvasHandle {
  fit: () => void;
  zoomBy: (f: number) => void;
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
    sizeMode,
    insetLeft,
    insetRight,
    onActivate,
    focus,
    initialView,
    onViewChange,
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
    let row = 0;
    const rec = (i: number, d: number): number => {
      const ch = m.kids[i];
      let y: number;
      if (expanded[i] && ch.length) {
        let first = 0;
        let last = 0;
        for (let j = 0; j < ch.length; j++) {
          const cy = rec(ch[j], d + 1);
          if (j === 0) first = cy;
          last = cy;
        }
        y = (first + last) / 2;
      } else {
        y = row * ROWH;
        row++;
      }
      X[i] = d * COLW;
      Y[i] = y;
      visible.push(i);
      return y;
    };
    rec(0, 0);
    return { X, Y, visible };
    // `version` changes whenever `expanded` is mutated in place.
  }, [m, version, expanded]);

  const onViewRef = useRef(onViewChange);
  onViewRef.current = onViewChange;
  const viewTimer = useRef<number | undefined>(undefined);
  const apply = useCallback(() => {
    const v = view.current;
    worldRef.current?.setAttribute("transform", `translate(${v.x},${v.y}) scale(${v.k})`);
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

  useImperativeHandle(
    ref,
    () => ({
      fit,
      zoomBy: (f) => {
        const { r } = area();
        const v = view.current;
        const k = Math.min(2.5, Math.max(0.05, v.k * f));
        const cx = r.width / 2;
        const cy = r.height / 2;
        animateTo({ k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) }, 140);
      },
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
    [fit, area, animateTo, centreOn],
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

  const { X, Y, visible } = layout;
  const edges: string[] = [];
  const fadedEdges: string[] = [];
  for (const i of visible) {
    const p = m.parent[i];
    if (p < 0) continue;
    const x1 = X[p] + NODEW;
    const y1 = Y[p];
    const x2 = X[i];
    const y2 = Y[i];
    const mx = (x1 + x2) / 2;
    (m.faded[i] ? fadedEdges : edges).push(`M${x1},${y1}C${mx},${y1} ${mx},${y2} ${x2},${y2}`);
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
  const maxName = NODEW - 27 - (hasKids ? 8 : 0) - (flags ? 34 : 0);
  return (
    <g
      data-i={i}
      transform={`translate(${x},${y - NODEH / 2})`}
      tabIndex={0}
      role="button"
      aria-label={`${m.name[i]}, ${meta}${hasKids ? (expanded ? ", expanded" : ", collapsed") : ""}${flags ? `, ${flags} flagged` : ""}`}
      aria-expanded={hasKids ? expanded : undefined}
      className={`node group cursor-pointer outline-none ${faded || group ? "opacity-55" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onKey(i, e.altKey);
        }
      }}
    >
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
        className={`box fill-none transition-[stroke] duration-150 ${selected ? "stroke-primary" : self ? "stroke-amber-500" : "stroke-border group-hover:stroke-ring"} group-focus-visible:stroke-ring`}
        strokeWidth={selected ? 2.5 : self ? 2 : 1}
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
          x={NODEW - (hasKids ? 16 : 10)}
          y={17}
          textAnchor="end"
          className="fill-amber-600 text-[11px] font-bold dark:fill-amber-400"
        >
          ⚑ {flags}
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
