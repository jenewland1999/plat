import { useState } from "react";
import { toast } from "sonner";
import { FolderOpenIcon, FolderPlusIcon, LoaderIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { IconButton } from "@/components/keys";
import { IconPicker } from "@/components/icon-picker";
import { MapIcon } from "@/components/map-icon";
import { DateText } from "@/components/bits";
import { api } from "@/lib/api";
import { forget, updateConfig } from "@/lib/maps-store";
import type { MapListItem } from "@/lib/types";

function MapRow({ map, onRemoved }: { map: MapListItem; onRemoved: (id: string) => void }) {
  const [title, setTitle] = useState(map.title);
  const [iconOpen, setIconOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const save = async (patch: Parameters<typeof api.updateMap>[1]) => {
    try {
      updateConfig(await api.updateMap(map.id, patch));
    } catch (e) {
      toast.error(`Couldn't save. ${(e as Error).message}`);
      setTitle(map.title);
    }
  };
  const rename = () => {
    const t = title.trim();
    if (!t) setTitle(map.title);
    else if (t !== map.title) void save({ title: t });
  };

  return (
    <li className="flex items-center gap-3 rounded-lg border p-2.5">
      <Popover open={iconOpen} onOpenChange={setIconOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Change the icon for ${map.title}`}
                className="hover:bg-muted focus-visible:ring-ring/50 flex size-10 shrink-0 items-center justify-center rounded-lg border outline-none focus-visible:ring-2"
              >
                <MapIcon mapId={map.id} icon={map.icon} className="size-5 text-xl" />
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>Change icon</TooltipContent>
        </Tooltip>
        <PopoverContent align="start" className="w-auto">
          <IconPicker
            busy={busy}
            onPick={(icon) => {
              setIconOpen(false);
              void save({ icon });
            }}
            onUpload={(file) => {
              setBusy(true);
              api
                .uploadIcon(map.id, file)
                .then((c) => {
                  updateConfig(c);
                  setIconOpen(false);
                })
                .catch((e: Error) => toast.error(`Couldn't use that image. ${e.message}`))
                .finally(() => setBusy(false));
            }}
          />
        </PopoverContent>
      </Popover>
      <div className="min-w-0 flex-1 space-y-1">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape" && title !== map.title) {
              e.preventDefault();
              e.stopPropagation();
              setTitle(map.title);
            }
          }}
          aria-label={`Name of the map for ${map.root}`}
          className="h-8 font-medium"
        />
        <p className="text-muted-foreground truncate px-0.5 font-mono text-xs">{map.root}</p>
        <p className="text-muted-foreground px-0.5 text-xs">
          {map.scanning ? (
            "Scanning now…"
          ) : map.scannedAt ? (
            <>
              Scanned <DateText ms={map.scannedAt} mode="relative" />
            </>
          ) : (
            "Not scanned yet"
          )}
        </p>
      </div>
      <IconButton label={`Remove ${map.title}`} side="left" onClick={() => setConfirm(true)}>
        <Trash2Icon />
      </IconButton>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {map.title} from Oakmap?</AlertDialogTitle>
            <AlertDialogDescription>
              The folder and its files stay as they are. Your flags are kept, so if you map this
              folder again, they come back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                api
                  .removeMap(map.id)
                  .then(() => {
                    forget(map.id);
                    onRemoved(map.id);
                    toast.success(`Removed ${map.title}`);
                  })
                  .catch((e: Error) => toast.error(`Couldn't remove it. ${e.message}`));
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

export function ManageMapsDialog({
  open,
  onOpenChange,
  maps,
  onAdd,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  maps: MapListItem[];
  onAdd: () => void;
  onRemoved: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Manage maps</DialogTitle>
          <DialogDescription>
            Rename a map, give it an icon, or remove it from Oakmap.
          </DialogDescription>
        </DialogHeader>
        <ul className="-mx-1 max-h-96 space-y-2 overflow-y-auto px-1">
          {maps.map((m) => (
            <MapRow key={m.id} map={m} onRemoved={onRemoved} />
          ))}
          {!maps.length && (
            <li className="text-muted-foreground py-6 text-center text-sm">No maps yet.</li>
          )}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onAdd}>
            <FolderPlusIcon /> Map a folder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AddMapDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAdded: (id: string) => void;
}) {
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const submit = async (p = path) => {
    setBusy(true);
    setError("");
    try {
      const { id } = await api.addMap(p.trim());
      onAdded(id);
      onOpenChange(false);
      setPath("");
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
        await submit(picked);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPicking(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Map a folder</DialogTitle>
            <DialogDescription>
              Choose a folder on this Mac, or type its path. Oakmap only reads names, sizes and
              dates. It scans in the background, so you can keep working.
            </DialogDescription>
          </DialogHeader>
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
            <Button type="submit" disabled={!path.trim() || busy}>
              {busy && <LoaderIcon className="animate-spin" />} Map this folder
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
