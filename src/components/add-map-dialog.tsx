import { useState } from "react";
import { toast } from "sonner";
import { CheckIcon, FolderOpenIcon, LoaderIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AreasPane, ColorsPane, FoldersPane } from "@/components/map-settings-dialog";
import { api } from "@/lib/api";
import { toPatch } from "@/lib/map-layout";
import { assignColors, DEFAULT_PALETTE } from "@/lib/palettes";
import type { MapLayout } from "@/lib/types";
import { cn } from "cn";
import { thisComputer } from "@/lib/platform";

const STEPS = ["Folder", "Folders", "Areas and key", "Colours"] as const;

const HINTS = [
  `Choose a folder on ${thisComputer}, or type its path. Only names, sizes and dates are read.`,
  "Choose what each top-level folder is. You can change all of this later in Map settings.",
  "Describe each area, so the key explains where things belong.",
  "Pick a colour theme for the areas.",
];

interface Found {
  root: string;
  folders: string[];
}

/** A new map's starting layout: every folder is an area, coloured in order from the default theme. */
function startLayout(folders: string[]): MapLayout {
  const colors = assignColors(folders, {}, DEFAULT_PALETTE);
  return {
    areas: Object.fromEntries(folders.map((n) => [n, { color: colors[n] }])),
    groups: [],
    hidden: [],
    palette: DEFAULT_PALETTE,
  };
}

/** Hidden folders get a colour only if they're shown later, so the theme's order isn't spent on them. */
function withoutHiddenColors(layout: MapLayout): MapLayout {
  const areas = { ...layout.areas };
  for (const n of layout.hidden) {
    const { color: _color, ...rest } = areas[n] ?? {};
    if (Object.keys(rest).length) areas[n] = rest;
    else delete areas[n];
  }
  return { ...layout, areas };
}

/** Maps a new folder. A short setup sets each top-level folder's role, the key and the colours. */
export function AddMapDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAdded: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <Wizard onClose={() => onOpenChange(false)} onAdded={onAdded} />}
    </Dialog>
  );
}

function Wizard({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const [step, setStep] = useState(0);
  const [path, setPath] = useState("");
  const [title, setTitle] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const inspect = async (p = path) => {
    setBusy(true);
    setError("");
    try {
      const r = await api.inspectFolder(p.trim());
      if (r.existing) {
        toast.info("That folder is already mapped, so it's open now.");
        onAdded(r.existing);
        onClose();
        return;
      }
      // Keep earlier choices when the same folder is checked again after going back.
      if (r.root !== found?.root) {
        setFound({ root: r.root, folders: r.folders });
        setLayout(startLayout(r.folders));
        setTitle(r.title);
      }
      setStep(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const choose = async () => {
    setPicking(true);
    try {
      const { path: picked } = await api.pickFolder();
      if (picked) {
        setPath(picked);
        await inspect(picked);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPicking(false);
    }
  };

  const finish = async (withLayout: boolean) => {
    if (!found || !layout) return;
    setBusy(true);
    try {
      const setup = withLayout
        ? { title: title.trim() || undefined, layout: toPatch(withoutHiddenColors(layout)) }
        : { layout: { palette: DEFAULT_PALETTE } };
      const { id } = await api.addMap(found.root, setup);
      onAdded(id);
      onClose();
    } catch (e) {
      toast.error(`Couldn't add the map. ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const invalid = !!layout?.groups.some((g) => !g.name.trim());
  const last = step === STEPS.length - 1;
  const pane = layout && found && { layout, onChange: setLayout, folders: found.folders };

  return (
    <DialogContent
      className={cn(
        "flex flex-col",
        step === 0 ? "sm:max-w-lg" : "h-[min(85vh,760px)] sm:max-w-2xl",
      )}
    >
      <DialogHeader>
        <DialogTitle>Map a folder</DialogTitle>
        <DialogDescription>{HINTS[step]}</DialogDescription>
      </DialogHeader>
      <ol className="flex items-center gap-1 text-xs" aria-label="Setup steps">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? "step" : undefined}
            className="flex items-center gap-1"
          >
            {i > 0 && <span className="bg-border mx-1 h-px w-4" aria-hidden />}
            <span
              className={cn(
                "grid size-5 place-items-center rounded-full border text-[10px] font-medium",
                i < step && "bg-primary/15 border-primary/40",
                i === step && "bg-primary text-primary-foreground border-primary",
              )}
            >
              {i < step ? <CheckIcon className="size-3" /> : i + 1}
            </span>
            <span className={cn(i === step ? "font-medium" : "text-muted-foreground")}>{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void inspect();
          }}
        >
          <div className="flex gap-2">
            <Input
              autoFocus
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="~/Documents"
              aria-label="Folder path"
              className="font-mono"
              aria-invalid={!!error}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => void choose()}
              disabled={picking || busy}
            >
              {picking ? <LoaderIcon className="animate-spin" /> : <FolderOpenIcon />} Choose…
            </Button>
          </div>
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!path.trim() || busy}>
              {busy && <LoaderIcon className="animate-spin" />} Next
            </Button>
          </DialogFooter>
        </form>
      ) : (
        pane && (
          <>
            <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 py-1">
              {step === 1 && (
                <div className="flex flex-col gap-6">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Map name</span>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Map name"
                    />
                  </label>
                  {found.folders.length ? (
                    <FoldersPane {...pane} />
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      This folder has no folders inside it, so there's nothing to set up.
                    </p>
                  )}
                </div>
              )}
              {step === 2 && <AreasPane {...pane} />}
              {step === 3 && <ColorsPane {...pane} confirmRecolor={false} />}
            </div>
            <DialogFooter className="sm:justify-between">
              <Button variant="ghost" onClick={() => void finish(false)} disabled={busy}>
                Skip setup
              </Button>
              <div className="flex items-center gap-2">
                {invalid && <p className="text-destructive text-xs">Every group needs a name.</p>}
                <Button variant="outline" onClick={() => setStep(step - 1)} disabled={busy}>
                  Back
                </Button>
                {last ? (
                  <Button onClick={() => void finish(true)} disabled={busy || invalid}>
                    {busy && <LoaderIcon className="animate-spin" />} Map this folder
                  </Button>
                ) : (
                  <Button onClick={() => setStep(step + 1)} disabled={invalid}>
                    Next
                  </Button>
                )}
              </div>
            </DialogFooter>
          </>
        )
      )}
    </DialogContent>
  );
}
