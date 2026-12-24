import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { measurer, truncatePath } from "@/lib/truncate";
import { cn } from "cn";

/** A path that shortens from the middle outwards to fit its width. Hover or focus shows the full path. */
export function PathText({ path, className }: { path: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ width: number; font: string } | null>(null);

  // One element for the component's whole life, so the observer never watches a detached node.
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => {
      const cs = getComputedStyle(el);
      setBox({
        width: el.clientWidth,
        font: cs.font || `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const text = useMemo(() => {
    if (!box || box.width <= 0) return path;
    const measure = measurer(box.font);
    // A pixel of slack avoids sub-pixel rounding hiding the last character.
    return truncatePath(path, (s) => measure(s) <= box.width - 1);
  }, [path, box]);
  const shortened = text !== path;
  // Always controlled, so the tooltip never switches modes when the text starts or stops fitting.
  const [open, setOpen] = useState(false);

  return (
    <Tooltip open={shortened && open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <span
          ref={ref}
          className={cn("block min-w-0 overflow-hidden whitespace-nowrap", className)}
          tabIndex={shortened ? 0 : undefined}
          aria-label={shortened ? path : undefined}
        >
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-lg break-all">{path}</TooltipContent>
    </Tooltip>
  );
}
