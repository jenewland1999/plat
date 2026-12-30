import { useEffect, useState, type CSSProperties } from "react";
import { ScanIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { IconButton } from "@/components/keys";
import type { ZoomBarPosition } from "@/lib/settings";
import { cn } from "cn";

const GAP = 12;
/** Room for the closed "Areas and key" button in the top-left corner. */
const LEGEND_BUTTON = 52;
/** Room for the status line in the bottom-left corner. */
const STATUS = 40;
/** Room for the selection bar at the bottom centre. */
const SELECTION_BAR = 60;

/**
 * Zoom controls that float over the map. They keep clear of the legend, the side panel,
 * the status line and the selection bar.
 */
export function ZoomBar({
  position,
  insetLeft,
  insetRight,
  selecting,
  onZoomIn,
  onZoomOut,
  onFit,
  onReset,
  subscribe,
}: {
  position: ZoomBarPosition;
  /** Width taken by the open legend on the left, or 0. */
  insetLeft: number;
  /** Width taken by the side panel on the right, or 0. */
  insetRight: number;
  /** The selection bar is showing at the bottom centre. */
  selecting: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  /** Zooms to 100%. */
  onReset: () => void;
  /** Registers a listener for the map's zoom level, as a scale where 1 is 100%. */
  subscribe: (listener: (k: number) => void) => () => void;
}) {
  const [pct, setPct] = useState(100);
  useEffect(() => subscribe((k) => setPct(Math.round(k * 100))), [subscribe]);
  const vertical = position !== "n" && position !== "s";
  const left = insetLeft + GAP;
  const right = insetRight + GAP;
  const style: CSSProperties = {};
  if (position.includes("w")) style.left = left;
  if (position.includes("e")) style.right = right;
  if (position === "n" || position === "s") {
    style.left = `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)`;
    style.transform = "translateX(-50%)";
  }
  if (position === "w" || position === "e") {
    style.top = "50%";
    style.transform = "translateY(-50%)";
  }
  // The closed legend button sits in the top-left corner; the open legend is covered by insetLeft.
  if (position === "nw") style.top = insetLeft ? GAP : LEGEND_BUTTON;
  else if (position.startsWith("n")) style.top = GAP;
  // The status line can be wider than the open legend, so stay above it either way.
  if (position === "sw") style.bottom = STATUS;
  else if (position === "s") style.bottom = selecting ? SELECTION_BAR + GAP : GAP;
  else if (position === "se") style.bottom = GAP;

  const side = position.includes("w")
    ? "right"
    : position.includes("e")
      ? "left"
      : position === "n"
        ? "bottom"
        : "top";
  return (
    <div
      role="toolbar"
      aria-label="Zoom"
      aria-orientation={vertical ? "vertical" : "horizontal"}
      style={style}
      className={cn(
        "bg-background/95 supports-backdrop-filter:bg-background/85 absolute z-10 flex items-center gap-1 rounded-xl border p-1.5 shadow-sm backdrop-blur-md transition-[left,right,top,bottom] duration-150",
        vertical ? "flex-col" : "flex-row",
      )}
    >
      <IconButton label="Zoom in" keys="plus" side={side} size="icon-lg" onClick={onZoomIn}>
        <ZoomInIcon className="size-5" />
      </IconButton>
      <IconButton
        label={`Zoom ${pct}%. Reset to 100%`}
        tip="Reset to 100%"
        side={side}
        size={vertical ? "icon-lg" : "sm"}
        onClick={onReset}
        className="text-muted-foreground hover:text-foreground px-1 text-xs font-medium tabular-nums"
      >
        {pct}%
      </IconButton>
      <IconButton label="Zoom out" keys="-" side={side} size="icon-lg" onClick={onZoomOut}>
        <ZoomOutIcon className="size-5" />
      </IconButton>
      <IconButton label="Fit to screen" keys="0" side={side} size="icon-lg" onClick={onFit}>
        <ScanIcon className="size-5" />
      </IconButton>
    </div>
  );
}
