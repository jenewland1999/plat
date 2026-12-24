import { ChevronDownIcon, MapIcon } from "lucide-react";
import { Keys } from "@/components/keys";
import type { Model } from "@/lib/model";
import type { MapConfig } from "@/lib/types";
import { cn } from "cn";

export const LEGEND_WIDTH = 330;

interface Props {
  model: Model;
  config: MapConfig;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReveal: (i: number) => void;
}

export function Legend({ model: m, config, open, onOpenChange, onReveal }: Props) {
  const areas = m.kids[0].filter((c) => !m.isGroup[c]);
  const groups = m.kids[0].filter((c) => m.isGroup[c]);
  return (
    <div
      className={cn(
        "bg-background/95 supports-backdrop-filter:bg-background/85 absolute top-3 left-3 z-10 flex max-h-[calc(100%-1.5rem)] flex-col rounded-xl border shadow-sm backdrop-blur-md",
        open ? "w-[330px]" : "w-auto",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="legend-body"
        aria-keyshortcuts="L"
        onClick={() => onOpenChange(!open)}
        className="hover:bg-muted/50 focus-visible:ring-ring/50 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3"
      >
        <MapIcon className="text-muted-foreground size-4" />
        Areas and key
        <Keys keys="l" className="ml-auto" />
        <ChevronDownIcon
          className={cn("text-muted-foreground size-4 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div
          id="legend-body"
          className="flex min-h-0 flex-col gap-3 overflow-y-auto border-t px-3 py-3 text-sm"
        >
          <ul className="flex flex-col gap-2">
            {areas.map((c) => {
              const a = config.areas?.[m.name[c]];
              return (
                <li key={c} className="grid grid-cols-[auto_1fr] gap-x-2">
                  <span
                    className="mt-1.5 size-2.5 rounded-full"
                    style={{ background: `hsl(${m.hue[c]} 65% 50%)` }}
                    aria-hidden
                  />
                  <div>
                    <button
                      type="button"
                      onClick={() => onReveal(c)}
                      className="font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {m.name[c]}
                    </button>
                    {a?.question && <span className="text-muted-foreground"> — {a.question}</span>}
                    {a?.description && (
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {a.description}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {groups.length > 0 && (
            <ul className="flex flex-col gap-2 border-t pt-3">
              {groups.map((g) => (
                <li key={g} className="grid grid-cols-[auto_1fr] gap-x-2">
                  <span
                    className="border-muted-foreground mt-1.5 size-2.5 rounded-full border border-dashed"
                    aria-hidden
                  />
                  <div>
                    <button
                      type="button"
                      onClick={() => onReveal(g)}
                      className="font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {m.name[g]}
                    </button>
                    {m.desc[g] && (
                      <p className="text-muted-foreground text-xs leading-relaxed">{m.desc[g]}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="text-muted-foreground flex flex-col gap-1.5 border-t pt-3 text-xs">
            <p>
              The bar under each folder shows how many files it holds. Dashed boxes are view only.
            </p>
            <p>Click a folder to open or close it. ⌥-click opens or closes everything below it.</p>
            {config.notes?.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
