import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  CheckIcon,
  ChevronDownIcon,
  FolderPlusIcon,
  LoaderIcon,
  Settings2Icon,
} from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OakmapLogo } from "@/components/brand";
import { MapIcon } from "@/components/map-icon";
import { MapView } from "@/components/map-view";
import { AddMapDialog, ManageMapsDialog } from "@/components/manage-maps";
import { ScanCard, ScanLoader } from "@/components/scan-loader";
import { dismissFinished, load, prepare, refreshList, useMaps, warmUp } from "@/lib/maps-store";
import { plural } from "@/lib/format";

const LAST = "folder-map:last-map";

function setUrl(id: string) {
  const u = new URL(location.href);
  u.searchParams.set("map", id);
  history.replaceState(null, "", u);
  localStorage.setItem(LAST, id);
}

interface ShellActions {
  active: string | null;
  choose: (id: string) => void;
  add: () => void;
  manage: () => void;
}
const Shell = createContext<ShellActions>({
  active: null,
  choose: () => {},
  add: () => {},
  manage: () => {},
});

export default function App() {
  const store = useMaps();
  const [active, setActive] = useState<string | null>(
    () => new URLSearchParams(location.search).get("map") ?? localStorage.getItem(LAST),
  );
  /** Maps that have been mounted. They stay mounted, hidden, so switching is instant. */
  const [mounted, setMounted] = useState<string[]>([]);
  /** The map on screen. Kept apart from `active`, which can point at a map still loading. */
  const [onScreen, setOnScreen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState("");

  const show = useCallback((id: string) => {
    setActive(id);
    setOnScreen(id);
    setUrl(id);
    setMounted((m) => (m.includes(id) ? m : [...m, id]));
    dismissFinished(id);
  }, []);

  // First load: show the last map, then load the others quietly.
  useEffect(() => {
    refreshList()
      .then((d) => {
        const known = (id: string | null) => !!id && d.maps.some((m) => m.id === id);
        const first = known(active) ? active! : (d.current ?? d.maps[0]?.id ?? null);
        if (!first) return setAdding(true);
        setActive(first);
        setUrl(first);
        load(first)
          .then(() => {
            show(first);
            warmUp(first);
          })
          .catch((e: Error) => setError(e.message));
      })
      .catch(() => undefined);
    // Runs once on load.
  }, []); // oxlint-disable-line react-hooks/exhaustive-deps

  const loadedRef = useRef(store);
  loadedRef.current = store;

  /** Switches at once when the map is loaded. A map that needs its first scan loads in the background. */
  const choose = useCallback(
    (id: string) => {
      const { loaded, maps } = loadedRef.current;
      if (loaded[id]) return show(id);
      if (!onScreen) {
        setActive(id);
        setUrl(id);
        void load(id).then(
          () => show(id),
          (e: Error) => setError(e.message),
        );
        return;
      }
      if (maps.find((m) => m.id === id)?.scannedAt) {
        void load(id).then(
          () => show(id),
          (e: Error) => toast.error(e.message),
        );
        return;
      }
      setHidden((h) => {
        const n = new Set(h);
        n.delete(id);
        return n;
      });
      prepare(id);
    },
    [onScreen, show],
  );

  const removed = (id: string) => {
    setMounted((m) => m.filter((x) => x !== id));
    if (id !== active) return;
    const rest = store.maps.filter((m) => m.id !== id);
    const next = rest.find((m) => store.loaded[m.id]) ?? rest[0];
    setOnScreen(null);
    setActive(next?.id ?? null);
    if (next)
      void load(next.id).then(
        () => show(next.id),
        (e: Error) => setError(e.message),
      );
  };

  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;
  // Each map gets one stable function, so switching never re-renders the maps.
  const isActive = useMemo(() => {
    const fns: Record<string, () => boolean> = {};
    return (id: string) => (fns[id] ??= () => onScreenRef.current === id);
  }, []);
  const brand = useMemo(() => <Brand />, []);
  const shell = useMemo(
    () => ({ active, choose, add: () => setAdding(true), manage: () => setManaging(true) }),
    [active, choose],
  );

  useEffect(() => {
    const t = store.maps.find((m) => m.id === onScreen)?.title;
    document.title = t ? `${t} · Oakmap` : "Oakmap";
  }, [onScreen, store.maps]);

  // Loaded maps mount hidden while the browser is idle, so even the first switch is instant.
  useEffect(() => {
    if (!onScreen) return;
    const next = Object.keys(store.loaded).find((id) => !mounted.includes(id));
    if (!next) return;
    const h = requestIdleCallback(() => setMounted((m) => (m.includes(next) ? m : [...m, next])), {
      timeout: 2000,
    });
    return () => cancelIdleCallback(h);
  }, [store.loaded, mounted, onScreen]);

  const current = store.maps.find((m) => m.id === active);

  // Background scans of new maps, and finished ones waiting for a switch. A hidden card
  // comes back when its scan finishes.
  const cards = onScreen
    ? [
        ...Object.keys(store.jobs).filter(
          (id) => !hidden.has(id) && !store.loaded[id] && !store.finished.includes(id),
        ),
        ...store.finished,
      ].filter((id, n, a) => a.indexOf(id) === n && id !== onScreen)
    : [];

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={150}>
      <Shell.Provider value={shell}>
        <div className="h-full">
          {mounted.map((id) => {
            const data = store.loaded[id];
            if (!data) return null;
            return (
              <div key={id} hidden={id !== onScreen} className="h-full">
                <MapView
                  config={data.config}
                  scan={data.scan}
                  brand={brand}
                  isActive={isActive(id)}
                  hasUpdate={!!data.pending}
                />
              </div>
            );
          })}
          {!onScreen && (
            <div className="flex h-full flex-col">
              <header className="flex h-12 shrink-0 items-center border-b px-3">{brand}</header>
              <div className="min-h-0 flex-1">
                {error ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                    <OakmapLogo className="size-12 opacity-60" />
                    <p className="text-destructive font-medium">Couldn't load the map.</p>
                    <p className="text-muted-foreground max-w-lg text-sm">{error}</p>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => location.reload()}>
                        Try again
                      </Button>
                      <Button onClick={() => setAdding(true)}>Map a folder</Button>
                    </div>
                  </div>
                ) : active && current ? (
                  <ScanLoader
                    title={current.title}
                    root={current.root}
                    status={store.jobs[active]}
                  />
                ) : store.ready && !store.maps.length ? (
                  <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
                    <OakmapLogo className="size-16" />
                    <div>
                      <p className="text-lg font-semibold">Welcome to Oakmap</p>
                      <p className="text-muted-foreground text-sm">
                        Map a folder to see everything in it at a glance.
                      </p>
                    </div>
                    <Button onClick={() => setAdding(true)}>
                      <FolderPlusIcon /> Map a folder
                    </Button>
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <OakmapLogo growing className="size-14" />
                  </div>
                )}
              </div>
            </div>
          )}
          {cards.length > 0 && (
            <div className="fixed bottom-12 left-3 z-50 flex flex-col gap-2">
              {cards.map((id) => {
                const info = store.maps.find((m) => m.id === id);
                const ready = store.finished.includes(id);
                return (
                  <ScanCard
                    key={id}
                    title={info?.title ?? id}
                    status={store.jobs[id]}
                    ready={ready}
                    onSwitch={() => show(id)}
                    onDismiss={() => {
                      if (ready) dismissFinished(id);
                      else setHidden((h) => new Set(h).add(id));
                    }}
                  />
                );
              })}
            </div>
          )}
          <AddMapDialog
            open={adding}
            onOpenChange={setAdding}
            onAdded={(id) => {
              void refreshList().then(() => {
                setManaging(false);
                choose(id);
              });
            }}
          />
          <ManageMapsDialog
            open={managing}
            onOpenChange={setManaging}
            maps={store.maps}
            onAdd={() => setAdding(true)}
            onRemoved={removed}
          />
          <Toaster position="bottom-right" />
        </div>
      </Shell.Provider>
    </TooltipProvider>
  );
}

/** The app name and map switcher. It reads the maps itself, so the maps around it never re-render. */
function Brand() {
  const store = useMaps();
  const { active, choose, add, manage } = useContext(Shell);
  const current = store.maps.find((m) => m.id === active);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="flex items-center gap-1.5 px-1">
        <OakmapLogo className="size-5.5" />
        <span className="text-[15px] font-semibold tracking-tight">Oakmap</span>
      </div>
      <span aria-hidden className="text-muted-foreground/50 text-lg font-light">
        /
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="max-w-60 gap-2 px-2 font-medium"
            aria-label={`Map: ${current?.title ?? "none"}. Switch map`}
          >
            {current && <MapIcon mapId={current.id} icon={current.icon} />}
            <span className="truncate">{current?.title ?? "Choose a map"}</span>
            <ChevronDownIcon className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-80">
          <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
            Maps
          </DropdownMenuLabel>
          {store.maps.map((mp) => {
            const job = store.jobs[mp.id];
            return (
              <DropdownMenuItem
                key={mp.id}
                onSelect={() => choose(mp.id)}
                className="gap-2.5 py-1.5"
              >
                <span className="bg-muted/60 flex size-8 shrink-0 items-center justify-center rounded-md">
                  <MapIcon mapId={mp.id} icon={mp.icon} className="size-4.5 text-base" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{mp.title}</span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {job
                      ? `Scanning… ${plural(job.files, "file")}`
                      : !mp.scannedAt
                        ? "Not scanned yet"
                        : mp.root.replace(/^\/Users\/[^/]+/, "~")}
                  </span>
                </span>
                {job ? (
                  <LoaderIcon className="text-muted-foreground animate-spin" />
                ) : mp.id === active ? (
                  <CheckIcon />
                ) : null}
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={add}>
            <FolderPlusIcon /> Map a folder…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={manage}>
            <Settings2Icon /> Manage maps…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
