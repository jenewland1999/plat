import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { measurer, truncatePath } from "@/lib/truncate";
import { cn } from "cn";

/** A path that shortens from the middle outwards to fit its width. Hover or focus shows the full path. */
export function PathText({ path, className }: { path: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const text = useMemo(() => {
    const el = ref.current;
    if (!width || !el) return path;
    const cs = getComputedStyle(el);
    const measure = measurer(cs.font || `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`);
    return truncatePath(path, (s) => measure(s) <= width);
  }, [path, width]);

  const span = (
    <span
      ref={ref}
      className={cn("block min-w-0 overflow-hidden whitespace-nowrap", className)}
      tabIndex={text !== path ? 0 : undefined}
    >
      {text}
    </span>
  );
  if (text === path) return span;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{span}</TooltipTrigger>
      <TooltipContent className="max-w-lg break-all">{path}</TooltipContent>
    </Tooltip>
  );
}
