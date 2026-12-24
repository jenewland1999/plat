import { useCallback, useEffect, useState } from "react";
import { ChevronDownIcon, FolderPlusIcon, LoaderIcon, MapIcon } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { MapView } from "@/components/map-view";
import { api } from "@/lib/api";
import type { MapConfig, MapInfo, ScanResult } from "@/lib/types";

function useMapId() {
  const [id, setId] = useState<string | null>(() =>
    new URLSearchParams(location.search).get("map"),
  );
  const change = useCallback((next: string) => {
    const u = new URL(location.href);
    u.searchParams.set("map", next);
    history.replaceState(null, "", u);
    setId(next);
  }, []);
  return [id, change] as const;
}

export default function App() {
  const [maps, setMaps] = useState<MapInfo[]>([]);
  const [mapId, setMapId] = useMapId();
  const [config, setConfig] = useState<MapConfig | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api
      .maps()
      .then((d) => {
        setMaps(d.maps);
        if (!mapId && d.current) setMapId(d.current);
        else if (!mapId) setAdding(true);
      })
      .catch((e: Error) => setError(e.message));
    // Runs once on load.
  }, []); // oxlint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mapId) return;
    let live = true;
    setConfig(null);
    setScan(null);
    setError("");
    Promise.all([api.config(mapId), api.scan(mapId)])
      .then(([c, s]) => {
        if (!live) return;
        setConfig(c);
        setScan(s);
        document.title = `${c.title} map`;
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [mapId]);

  const rescan = useCallback(async () => {
    if (!mapId) return;
    setScan(await api.scan(mapId, true));
  }, [mapId]);

  const switcher = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="max-w-64 gap-2 px-2 font-semibold"
          aria-label={`Map: ${config?.title ?? "none"}. Switch map`}
        >
          <MapIcon className="text-muted-foreground" />
          <span className="truncate">{config?.title ?? "Folder map"}</span>
          <ChevronDownIcon className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Maps</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mapId ?? ""} onValueChange={setMapId}>
          {maps.map((mp) => (
            <DropdownMenuRadioItem key={mp.id} value={mp.id} className="flex-col items-start gap-0">
              <span>{mp.title}</span>
              <span className="text-muted-foreground w-full truncate font-mono text-xs">
                {mp.root}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setAdding(true)}>
          <FolderPlusIcon /> Map another folder…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={150}>
      <div className="h-full">
        {config && scan ? (
          <MapView
            key={config.id}
            config={config}
            scan={scan}
            switcher={switcher}
            onRescan={rescan}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            {error ? (
              <>
                <p className="text-destructive font-medium">Couldn't load the map.</p>
                <p className="text-muted-foreground max-w-lg text-sm">{error}</p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => location.reload()}>
                    Try again
                  </Button>
                  <Button onClick={() => setAdding(true)}>Map a folder</Button>
                </div>
              </>
            ) : mapId ? (
              <>
                <LoaderIcon className="text-muted-foreground size-6 animate-spin" />
                <p className="text-muted-foreground text-sm" role="status">
                  Scanning {maps.find((x) => x.id === mapId)?.root ?? "the folder"}…
                </p>
              </>
            ) : null}
          </div>
        )}
        <AddMapDialog
          open={adding}
          onOpenChange={setAdding}
          onAdded={async (id) => {
            setMaps((await api.maps()).maps);
            setMapId(id);
          }}
        />
        <Toaster position="bottom-right" />
      </div>
    </TooltipProvider>
  );
}

function AddMapDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAdded: (id: string) => Promise<void>;
}) {
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const { id } = await api.addMap(path.trim());
      await onAdded(id);
      onOpenChange(false);
      setPath("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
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
              Enter the full path of a folder on this Mac. The map only reads names, sizes and
              dates.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="~/Documents"
            aria-label="Folder path"
            className="font-mono"
            aria-invalid={!!error}
          />
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={!path.trim() || busy}>
              {busy && <LoaderIcon className="animate-spin" />} Open map
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
