import type { ReactNode } from "react";
import { LaptopIcon, MoonIcon, SunIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Keys } from "@/components/keys";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  setSettings,
  useSettings,
  ZOOM_BAR_POSITIONS,
  type Theme,
  type ZoomBarPosition,
} from "@/lib/settings";
import { cn } from "cn";
import { thisComputer } from "@/lib/platform";

/** Makes the chosen option stand out from the others. */
const ON =
  "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:border-primary";

/** The 3×3 grid the zoom bar can sit in. The centre cell is the map itself. */
const GRID: (ZoomBarPosition | null)[] = ["nw", "n", "ne", "w", null, "e", "sw", "s", "se"];

function Row({
  label,
  hint,
  keys,
  children,
}: {
  label: string;
  hint?: string;
  keys?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-medium">
          {label}
          {keys && <Keys keys={keys} />}
        </div>
        {hint && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const s = useSettings();
  const label = (p: ZoomBarPosition) => ZOOM_BAR_POSITIONS.find((z) => z.value === p)!.label;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>These apply to every map on {thisComputer}.</DialogDescription>
        </DialogHeader>
        <div className="divide-y">
          <Row label="Theme" keys="t">
            <ToggleGroup
              type="single"
              variant="outline"
              value={s.theme}
              onValueChange={(v) => v && setSettings({ theme: v as Theme })}
              aria-label="Theme"
            >
              <ToggleGroupItem className={ON} value="system" aria-label="System">
                <LaptopIcon /> System
              </ToggleGroupItem>
              <ToggleGroupItem className={ON} value="light" aria-label="Light">
                <SunIcon /> Light
              </ToggleGroupItem>
              <ToggleGroupItem className={ON} value="dark" aria-label="Dark">
                <MoonIcon /> Dark
              </ToggleGroupItem>
            </ToggleGroup>
          </Row>
          <Row
            label="Dates"
            keys="d"
            hint={s.dateMode === "relative" ? "Such as “3 days ago”" : "The exact date and time"}
          >
            <ToggleGroup
              type="single"
              variant="outline"
              value={s.dateMode}
              onValueChange={(v) => v && setSettings({ dateMode: v as "relative" | "absolute" })}
              aria-label="Dates"
            >
              <ToggleGroupItem className={ON} value="relative">
                Relative
              </ToggleGroupItem>
              <ToggleGroupItem className={ON} value="absolute">
                Exact
              </ToggleGroupItem>
            </ToggleGroup>
          </Row>
          <Row
            label="Sizes"
            keys="s"
            hint={s.sizeMode === "short" ? "Such as “2.4 MB”" : "The exact number of bytes"}
          >
            <ToggleGroup
              type="single"
              variant="outline"
              value={s.sizeMode}
              onValueChange={(v) => v && setSettings({ sizeMode: v as "short" | "exact" })}
              aria-label="Sizes"
            >
              <ToggleGroupItem className={ON} value="short">
                Short
              </ToggleGroupItem>
              <ToggleGroupItem className={ON} value="exact">
                Exact
              </ToggleGroupItem>
            </ToggleGroup>
          </Row>
          <Row
            label="Zoom controls"
            hint={`Shown at the ${label(s.zoomBarPosition).toLowerCase()}`}
          >
            <div
              role="radiogroup"
              aria-label="Zoom controls position"
              className="bg-muted/40 grid size-24 grid-cols-3 gap-1 rounded-lg border p-1"
            >
              {GRID.map((p, n) =>
                p ? (
                  <Tooltip key={p}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={s.zoomBarPosition === p}
                        aria-label={label(p)}
                        onClick={() => setSettings({ zoomBarPosition: p })}
                        className={cn(
                          "focus-visible:ring-ring/50 rounded-sm border outline-none focus-visible:ring-3",
                          s.zoomBarPosition === p
                            ? "bg-primary border-primary"
                            : "bg-background hover:bg-muted",
                        )}
                      />
                    </TooltipTrigger>
                    <TooltipContent side="top">{label(p)}</TooltipContent>
                  </Tooltip>
                ) : (
                  <span key={n} aria-hidden />
                ),
              )}
            </div>
          </Row>
        </div>
      </DialogContent>
    </Dialog>
  );
}
