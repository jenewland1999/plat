import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatAbsolute, formatDate, formatSize, type DateMode, type SizeMode } from "@/lib/format";
import type { Flag } from "@/lib/types";
import { ChevronRightIcon, FlagIcon } from "lucide-react";
import { cn } from "cn";

/** A date in the chosen style. Hover shows the other style. */
export function DateText({ ms, mode }: { ms: number; mode: DateMode }) {
  if (!ms) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <time dateTime={new Date(ms).toISOString()} className="whitespace-nowrap">
          {formatDate(ms, mode)}
        </time>
      </TooltipTrigger>
      <TooltipContent>
        {mode === "relative" ? formatAbsolute(ms) : formatDate(ms, "relative")}
      </TooltipContent>
    </Tooltip>
  );
}

/** A size in the chosen style. Hover shows the other style. */
export function SizeText({ bytes, mode }: { bytes: number; mode: SizeMode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="whitespace-nowrap tabular-nums">{formatSize(bytes, mode)}</span>
      </TooltipTrigger>
      <TooltipContent>{formatSize(bytes, mode === "short" ? "exact" : "short")}</TooltipContent>
    </Tooltip>
  );
}

export function FlagDetail({ flag }: { flag: Flag }) {
  return (
    <div className="flex flex-col gap-1.5">
      {flag.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {flag.tags.map((t) => (
            <span
              key={t}
              className="rounded-sm bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300"
            >
              {t}
            </span>
          ))}
        </div>
      )}
      {flag.comment && <p className="text-sm whitespace-pre-wrap">{flag.comment}</p>}
      {!flag.tags.length && !flag.comment && (
        <p className="text-muted-foreground text-sm">No responses or comment.</p>
      )}
    </div>
  );
}

/** Wraps a trigger so hovering or focusing it shows the flag's responses and comment. */
export function FlagHover({
  flag,
  children,
  hint = "Click to edit",
}: {
  flag: Flag | undefined;
  children: ReactNode;
  hint?: string;
}) {
  if (!flag) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side="left"
        className="flex max-w-xs flex-col items-start gap-1.5 border bg-popover p-3 text-popover-foreground shadow-md [&>span:last-child:has(svg)]:hidden"
      >
        <strong className="flex items-center gap-1 text-xs font-semibold">
          <FlagIcon className="size-3 fill-amber-500 text-amber-500" /> Flagged
        </strong>
        <FlagDetail flag={flag} />
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

/** A side panel section heading that shows or hides the section below it. */
export function SectionHeading({
  id,
  controls,
  open,
  onOpenChange,
  children,
}: {
  id: string;
  controls: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <h3 id={id} className="min-w-0 text-sm font-semibold">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={controls}
        onClick={() => onOpenChange(!open)}
        className="hover:bg-muted/60 focus-visible:ring-ring/50 -ml-1 flex items-center gap-1 rounded-md py-0.5 pr-1.5 pl-0.5 text-left outline-none focus-visible:ring-2"
      >
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "text-muted-foreground size-4 shrink-0 transition-transform motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
        <span>{children}</span>
      </button>
    </h3>
  );
}
