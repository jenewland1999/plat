import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  CircleHelpIcon,
  FlagIcon,
  MapIcon,
  RefreshCwIcon,
  EllipsisVerticalIcon,
  SettingsIcon,
  SparklesIcon,
  XIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton, Keys } from "@/components/keys";
import { MapCanvas, type MapCanvasHandle } from "@/components/map-canvas";
import { DetailsPanel, PANEL_MIN, type PanelState } from "@/components/details-panel";
import { Legend, LEGEND_WIDTH } from "@/components/legend";
import { Search } from "@/components/search";
import { FlagDialog, type FlagRequest } from "@/components/flag-dialog";
import { HelpDialog } from "@/components/help-dialog";
import { SettingsDialog } from "@/components/settings-dialog";
import { MapSettingsDialog } from "@/components/map-settings-dialog";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { PreviewDialog, type PreviewState } from "@/components/preview/preview-dialog";
import { DateText } from "@/components/bits";
import { api } from "@/lib/api";
import { applyFlag, flagsText, parseFlagsImport, useFlags } from "@/lib/flags";
import { useNewItems } from "@/lib/new-items";
import { plural } from "@/lib/format";
import { isTyping, overlayOpen } from "@/lib/hotkeys";
import { ancestors, buildModel, folderKey, type Model } from "@/lib/model";
import { cycleTheme, setSettings, useSettings } from "@/lib/settings";
import { ZoomBar } from "@/components/zoom-bar";
import type { MapConfig, ScanResult } from "@/lib/types";
import { fromKeys, loadView, openKeys, saveView } from "@/lib/view-state";
import { applyPending, rescan as rescanMap } from "@/lib/maps-store";

/** A map opens fully folded: only the top folder shows its contents. */
function defaultExpanded(m: Model) {
  const e = new Uint8Array(m.N);
  e[0] = 1;
  return e;
}

function setBelow(m: Model, e: Uint8Array, i: number, v: 0 | 1) {
  const stack = [i];
  while (stack.length) {
    const n = stack.pop()!;
    e[n] = v;
    for (const c of m.kids[n]) stack.push(c);
  }
  e[0] = 1;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

interface Props {
  config: MapConfig;
  scan: ScanResult;
  /** The app name and map switcher, shown at the start of the toolbar. */
  brand: ReactNode;
  /**
   * Only the map on screen answers keyboard shortcuts. Others stay mounted and hidden, so
   * switching back is instant. A function, so switching doesn't re-render every map.
   */
  isActive: () => boolean;
  /** True when a newer scan found changes that aren't shown yet. */
  hasUpdate: boolean;
}

/** Room the zoom bar takes down the side of the map, including the gaps either side of it. */
const ZOOM_BAR_ROOM = 74;

/** Space between the selection bar and the edge of the map or the status line. */
const BAR_GAP = 16;

export const MapView = memo(function MapView({ config, scan, brand, isActive, hasUpdate }: Props) {
  const settings = useSettings();
  const m = useMemo(() => buildModel(config, scan), [config, scan]);
  // Open folders are remembered by path, so they survive rescans and reloads.
  const [saved] = useState(() => loadView(config.id));
  const expanded = useRef<Uint8Array>(null!);
  const builtFor = useRef<Model | null>(null);
  if (builtFor.current !== m) {
    expanded.current = builtFor.current
      ? fromKeys(m, openKeys(builtFor.current, expanded.current))
      : saved
        ? fromKeys(m, saved.open)
        : defaultExpanded(m);
    builtFor.current = m;
  }
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState(-1);
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [focus, setFocus] = useState<{ i: number; seq: number; children: boolean } | null>(null);
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const [flagReq, setFlagReq] = useState<FlagRequest | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [help, setHelp] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mapSettingsOpen, setMapSettingsOpen] = useState(false);

  // The selection bar sits at the bottom centre. When the map is too narrow for it to clear
  // the status line in the bottom-left corner, it moves up above the status line.
  const paneRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [barBottom, setBarBottom] = useState(BAR_GAP);
  const [barHeight, setBarHeight] = useState(0);
  const selecting = selection.size > 0;
  useLayoutEffect(() => {
    const pane = paneRef.current;
    const footer = footerRef.current;
    const bar = barRef.current;
    if (!selecting || !pane || !footer || !bar) return;
    const measure = () => {
      const p = pane.getBoundingClientRect();
      const f = footer.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      const barLeft = p.left + (p.width - b.width) / 2;
      setBarHeight(b.height);
      setBarBottom(barLeft < f.right + BAR_GAP ? p.bottom - f.top + BAR_GAP / 2 : BAR_GAP);
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const el of [pane, footer, bar]) ro.observe(el);
    return () => ro.disconnect();
  }, [selecting]);
  const topNames = useMemo(() => scan.folders.filter((f) => f[1] === 0).map((f) => f[0]), [scan]);
  const zoomLevel = useRef(1);
  const zoomListeners = useRef(new Set<(k: number) => void>());
  const subscribeZoom = useCallback((l: (k: number) => void) => {
    zoomListeners.current.add(l);
    l(zoomLevel.current);
    return () => void zoomListeners.current.delete(l);
  }, []);
  const [describeSeq, setDescribeSeq] = useState(0);
  const [scanning, setScanning] = useState(false);
  const canvas = useRef<MapCanvasHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const {
    flags,
    status: flagStatus,
    update: updateFlags,
    replace: replaceFlags,
  } = useFlags(config.id);
  const { items: newItems, dismiss: dismissNew } = useNewItems(config.id);

  const bump = () => setVersion((v) => v + 1);
  useEffect(() => {
    saveView(config.id, { open: openKeys(m, expanded.current) });
  }, [version, m, config.id]);
  const centre = (i: number, children: boolean) =>
    setFocus((f) => ({ i, children, seq: (f?.seq ?? 0) + 1 }));

  const flagCount = useMemo(() => {
    const c = new Int32Array(m.N);
    for (const k of Object.keys(flags)) {
      let i = k.startsWith("d:") ? m.pathIdx.get(k.slice(2)) : m.fFolder[m.fileByKey.get(k) ?? -1];
      for (; i !== undefined && i > 0; i = m.parent[i]) c[i]++;
    }
    return c;
  }, [flags, m]);
  const selfFlagged = useCallback(
    (i: number) => i > 0 && !m.isGroup[i] && !!flags[folderKey(m, i)],
    [flags, m],
  );

  // New items count towards their folder and every folder above it, like flags.
  const newCount = useMemo(() => {
    const c = new Int32Array(m.N);
    for (const k of Object.keys(newItems)) {
      let i = k.startsWith("d:") ? m.pathIdx.get(k.slice(2)) : m.fFolder[m.fileByKey.get(k) ?? -1];
      for (; i !== undefined && i > 0; i = m.parent[i]) c[i]++;
    }
    return c;
  }, [newItems, m]);
  const selfNew = useCallback(
    (i: number) => i > 0 && !m.isGroup[i] && !!newItems[folderKey(m, i)],
    [newItems, m],
  );
  const newCountAll = Object.keys(newItems).length;

  const activate = useCallback(
    (i: number, deep: boolean) => {
      const e = expanded.current;
      if (m.kids[i].length) {
        if (deep) setBelow(m, e, i, e[i] ? 0 : 1);
        else e[i] ^= 1;
        if (i === 0) e[0] = 1;
        bump();
      }
      setSelected(i);
      setPanel({ kind: "folder", i });
      centre(i, true);
    },
    [m],
  );

  const reveal = useCallback(
    (i: number, fileHit?: number) => {
      for (const a of ancestors(m, i)) expanded.current[a] = 1;
      bump();
      setSelected(i);
      setPanel({ kind: "folder", i, fileHit });
      centre(i, false);
      window.setTimeout(() => canvas.current?.flash(i), 260);
    },
    [m],
  );

  // Like reveal, but the current panel stays open, so a list can be worked through.
  const locate = useCallback(
    (i: number) => {
      for (const a of ancestors(m, i)) expanded.current[a] = 1;
      bump();
      setSelected(i);
      centre(i, false);
      window.setTimeout(() => canvas.current?.flash(i), 260);
    },
    [m],
  );

  const below = useCallback(
    (i: number, open: boolean) => {
      setBelow(m, expanded.current, i, open ? 1 : 0);
      bump();
      centre(i, true);
    },
    [m],
  );

  const closePanel = useCallback(() => {
    setPanel(null);
    setSelected(-1);
  }, []);

  const expandAll = () => {
    expanded.current.fill(1);
    bump();
    window.setTimeout(() => canvas.current?.fit(), 0);
  };
  // Close every folder. The top folder stays open so its areas stay visible.
  const collapseAll = () => {
    expanded.current.fill(0);
    expanded.current[0] = 1;
    bump();
    window.setTimeout(() => canvas.current?.fit(), 0);
  };

  const toggleKeys = useCallback((keys: string[], on: boolean) => {
    setSelection((s) => {
      const n = new Set(s);
      for (const k of keys) {
        if (on) n.add(k);
        else n.delete(k);
      }
      return n;
    });
  }, []);

  const openFlag = useCallback(
    (keys: string[], preset?: string) => setFlagReq({ keys, preset }),
    [],
  );
  const openFiles = useCallback(
    (path: string, reveal = false) => {
      api
        .open(config.id, path, reveal)
        .catch((e: Error) => toast.error(`Couldn't open it. ${e.message}`));
    },
    [config.id],
  );
  const copy = useCallback((text: string, what: string) => {
    void copyText(text).then(() => toast.success(`${what} copied`));
  }, []);

  const rescan = async () => {
    setScanning(true);
    try {
      await rescanMap(config.id);
      toast.success("Scan finished");
    } catch (e) {
      toast.error(`Scan failed. ${(e as Error).message}`);
    } finally {
      setScanning(false);
    }
  };

  const nFlags = Object.keys(flags).length;
  const nNew = newCountAll;
  const toggleNew = () => setPanel((p) => (p?.kind === "new" ? null : { kind: "new" }));
  const toggleFlags = () => setPanel((p) => (p?.kind === "flags" ? null : { kind: "flags" }));

  // Global shortcuts. Dialogs and menus handle their own keys.
  const handler = useRef<(e: KeyboardEvent) => void>(() => {});
  handler.current = (e: KeyboardEvent) => {
    if (!isActive() || e.defaultPrevented || overlayOpen()) return;
    const typing = isTyping(e.target);
    if (e.key === "Escape") {
      if (typing) return;
      if (panel) closePanel();
      else if (selection.size) setSelection(new Set());
      else if (settings.legendOpen) setSettings({ legendOpen: false });
      else return;
      e.preventDefault();
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const lower = k.toLowerCase();
    const folder = panel?.kind === "folder" && panel.i > 0 && !m.isGroup[panel.i] ? panel.i : -1;
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (k === "/") return run(() => searchRef.current?.focus());
    if (k === "?") return run(() => setHelp(true));
    if (k === ",") return run(() => setSettingsOpen(true));
    if (k === "+" || k === "=") return run(() => canvas.current?.zoomBy(1.25));
    if (k === "-" || k === "_") return run(() => canvas.current?.zoomBy(0.8));
    if (k === "0") return run(() => canvas.current?.fit());
    if (k === "ArrowLeft") return run(() => canvas.current?.pan(120, 0));
    if (k === "ArrowRight") return run(() => canvas.current?.pan(-120, 0));
    if (k === "ArrowUp") return run(() => canvas.current?.pan(0, 120));
    if (k === "ArrowDown") return run(() => canvas.current?.pan(0, -120));
    if (e.shiftKey) {
      if (lower === "e") return run(expandAll);
      if (lower === "c") return run(collapseAll);
      if (lower === "f") return run(toggleFlags);
      if (lower === "n") return run(toggleNew);
      if (lower === "r") return run(() => void rescan());
      return;
    }
    if (lower === "l") return run(() => setSettings({ legendOpen: !settings.legendOpen }));
    if (lower === "d")
      return run(() =>
        setSettings({ dateMode: settings.dateMode === "relative" ? "absolute" : "relative" }),
      );
    if (lower === "s")
      return run(() =>
        setSettings({ sizeMode: settings.sizeMode === "short" ? "exact" : "short" }),
      );
    if (lower === "t") return run(cycleTheme);
    if (lower === "f") {
      if (selection.size) return run(() => openFlag([...selection]));
      if (folder > 0) return run(() => openFlag([folderKey(m, folder)]));
    }
    if (lower === "n" && folder > 0) return run(() => setDescribeSeq((s) => s + 1));
    if (lower === "m" && folder > 0)
      return run(() => openFlag([folderKey(m, folder)], "Files missing"));
    if (panel?.kind === "folder" && m.kids[panel.i].length) {
      if (lower === "e") return run(() => below(panel.i, true));
      if (lower === "c") return run(() => below(panel.i, false));
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => handler.current(e);
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);

  const insetLeft = settings.legendOpen ? LEGEND_WIDTH + 24 : 0;
  // The side panel sits beside the map, not over it, so nothing on the right needs room.
  const insetRight = 0;
  // The map also keeps clear of the zoom bar when it sits down the left or right edge.
  const zoomSide = settings.zoomBarPosition;
  const vertical = zoomSide !== "n" && zoomSide !== "s";
  const mapInsetLeft = insetLeft + (vertical && zoomSide.includes("w") ? ZOOM_BAR_ROOM : 0);
  const mapInsetRight = insetRight + (vertical && zoomSide.includes("e") ? ZOOM_BAR_ROOM : 0);
  const sideWidth = useRef(settings.panelWidth);
  const totalFolders = m.N - 1 - m.isGroup.reduce((a, b) => a + b, 0);
  const online = m.fOnline.reduce((a, b) => a + b, 0);

  return (
    <div className="bg-background text-foreground flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        {brand}
        <div className="flex flex-1 justify-center px-2">
          <Search
            model={m}
            title={config.title}
            sizeMode={settings.sizeMode}
            inputRef={searchRef}
            onPick={reveal}
          />
        </div>
        <div className="flex items-center gap-0.5">
          {(nNew > 0 || panel?.kind === "new") && (
            <IconButton
              label={nNew ? `New (${nNew})` : "New"}
              keys="shift+n"
              onClick={toggleNew}
              aria-pressed={panel?.kind === "new"}
              size={nNew ? "sm" : "icon-sm"}
              className={nNew ? "gap-1.5 px-2" : undefined}
            >
              <SparklesIcon className={nNew ? "fill-sky-400 text-sky-500" : ""} />
              {nNew > 0 && (
                <span
                  aria-hidden
                  className="rounded-full bg-sky-500/15 px-1.5 text-[11px] leading-4.5 font-semibold text-sky-700 tabular-nums dark:text-sky-300"
                >
                  {nNew > 999 ? "999+" : nNew}
                </span>
              )}
            </IconButton>
          )}
          <IconButton
            label={nFlags ? `Flags (${nFlags})` : "Flags"}
            keys="shift+f"
            onClick={toggleFlags}
            aria-pressed={panel?.kind === "flags"}
            size={nFlags ? "sm" : "icon-sm"}
            className={nFlags ? "gap-1.5 px-2" : undefined}
          >
            <FlagIcon className={nFlags ? "fill-amber-500 text-amber-500" : ""} />
            {/* The count sits beside the icon so it never covers it. */}
            {nFlags > 0 && (
              <span
                aria-hidden
                className="bg-muted text-foreground rounded-full px-1.5 text-[11px] leading-4.5 font-semibold tabular-nums"
              >
                {nFlags > 999 ? "999+" : nFlags}
              </span>
            )}
          </IconButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label="Map actions">
                <EllipsisVerticalIcon />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
                This map
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={expandAll}>
                <ChevronsUpDownIcon /> Expand all
                <DropdownMenuShortcut>
                  <Keys keys="shift+e" />
                </DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={collapseAll}>
                <ChevronsDownUpIcon /> Collapse all
                <DropdownMenuShortcut>
                  <Keys keys="shift+c" />
                </DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void rescan()} disabled={scanning}>
                <RefreshCwIcon className={scanning ? "animate-spin" : ""} /> Scan again
                <DropdownMenuShortcut>
                  <Keys keys="shift+r" />
                </DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setMapSettingsOpen(true)}>
                <SlidersHorizontalIcon /> Map settings…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
                All maps
              </DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                checked={settings.legendOpen}
                onCheckedChange={(c) => setSettings({ legendOpen: c === true })}
              >
                Areas and key
                <DropdownMenuShortcut>
                  <Keys keys="l" />
                </DropdownMenuShortcut>
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <IconButton label="Settings" keys="," onClick={() => setSettingsOpen(true)}>
            <SettingsIcon />
          </IconButton>
          <IconButton label="Keyboard shortcuts" keys="?" onClick={() => setHelp(true)}>
            <CircleHelpIcon />
          </IconButton>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">
        <ResizablePanelGroup
          orientation="horizontal"
          onLayoutChanged={() => {
            const w = sideWidth.current;
            if (w >= PANEL_MIN) setSettings({ panelWidth: Math.round(w) });
          }}
        >
          <ResizablePanel id="map" minSize={320}>
            <div ref={paneRef} className="relative size-full overflow-hidden">
              <MapCanvas
                ref={canvas}
                model={m}
                expanded={expanded.current}
                version={version}
                selected={selected}
                flagCount={flagCount}
                selfFlagged={selfFlagged}
                newCount={newCount}
                selfNew={selfNew}
                sizeMode={settings.sizeMode}
                insetLeft={mapInsetLeft}
                insetRight={mapInsetRight}
                onActivate={activate}
                focus={focus}
                initialView={saved?.view}
                onViewChange={(view) => saveView(config.id, { view })}
                onZoom={(k) => {
                  zoomLevel.current = k;
                  zoomListeners.current.forEach((l) => l(k));
                }}
              />
              <Legend
                model={m}
                config={config}
                open={settings.legendOpen}
                onOpenChange={(o) => setSettings({ legendOpen: o })}
                onReveal={reveal}
              />
              <ZoomBar
                position={settings.zoomBarPosition}
                insetLeft={insetLeft}
                insetRight={insetRight}
                selectionTop={selecting ? barBottom + barHeight : 0}
                onZoomIn={() => canvas.current?.zoomBy(1.25)}
                onZoomOut={() => canvas.current?.zoomBy(0.8)}
                onFit={() => canvas.current?.fit()}
                onReset={() => canvas.current?.zoomTo(1)}
                subscribe={subscribeZoom}
              />
              <footer
                ref={footerRef}
                className="text-muted-foreground bg-background/80 pointer-events-none absolute bottom-2 left-3 z-0 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs backdrop-blur-sm"
              >
                <MapIcon className="size-3" />
                <span>
                  {plural(totalFolders, "folder")} · {plural(m.fName.length, "file")}
                  {online > 0 && ` (${online.toLocaleString("en-GB")} online only)`} · scanned{" "}
                  <DateText ms={scan.scannedAt} mode="relative" />
                </span>
                {hasUpdate && (
                  <Button
                    size="xs"
                    variant="secondary"
                    className="pointer-events-auto ml-1"
                    onClick={() => applyPending(config.id)}
                  >
                    <RefreshCwIcon /> Folder changed. Update map
                  </Button>
                )}
              </footer>
              {selection.size > 0 && (
                <div
                  ref={barRef}
                  role="region"
                  aria-label="Selection"
                  style={{ bottom: barBottom }}
                  className="bg-popover absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border py-1.5 pr-1.5 pl-3 shadow-lg"
                >
                  <span className="text-sm font-medium tabular-nums" aria-live="polite">
                    {selection.size} selected
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setSelection(new Set())}>
                    <XIcon /> Clear
                    {!panel && <Keys keys="esc" />}
                  </Button>
                  <Button size="sm" onClick={() => openFlag([...selection])}>
                    <FlagIcon /> Flag selected
                    <Keys
                      keys="f"
                      className="[&_kbd]:bg-primary-foreground/15 [&_kbd]:text-primary-foreground"
                    />
                  </Button>
                </div>
              )}
            </div>
          </ResizablePanel>
          {panel && (
            <>
              <ResizableHandle />
              <ResizablePanel
                id="side"
                defaultSize={settings.panelWidth}
                minSize={PANEL_MIN}
                maxSize="70%"
                collapsible
                collapsedSize={0}
                groupResizeBehavior="preserve-pixel-size"
                onResize={(size, _id, prev) => {
                  sideWidth.current = size.inPixels;
                  // Dragged fully right: the panel collapsed, so close it.
                  if (prev && size.inPixels < 1) closePanel();
                }}
              >
                <DetailsPanel
                  panel={panel}
                  model={m}
                  config={config}
                  flags={flags}
                  flagStatus={flagStatus}
                  newItems={newItems}
                  newCount={newCount}
                  onSeen={(keys) => void dismissNew(keys)}
                  onLocate={locate}
                  selection={selection}
                  dateMode={settings.dateMode}
                  sizeMode={settings.sizeMode}
                  onClose={closePanel}
                  onReveal={reveal}
                  onFlag={openFlag}
                  onCopy={copy}
                  onToggle={toggleKeys}
                  onPreview={(j, list) => setPreview({ list, pos: Math.max(0, list.indexOf(j)) })}
                  onOpen={openFiles}
                  onBelow={below}
                  describeSeq={describeSeq}
                  onRemoveFlags={(keys) => updateFlags((d) => keys.forEach((k) => delete d[k]))}
                  onClearFlags={() => replaceFlags({})}
                  onCopyFlags={() =>
                    void copyText(flagsText(flags, config.title)).then(() =>
                      toast.success(`Copied ${plural(nFlags, "flag")}. Paste them into the chat.`),
                    )
                  }
                  onExportFlags={() => {
                    const url = URL.createObjectURL(
                      new Blob(
                        [JSON.stringify({ flags, exportedAt: new Date().toISOString() }, null, 2)],
                        { type: "application/json" },
                      ),
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${config.id}-flags.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  onImportFlags={(file) => {
                    file
                      .text()
                      .then((t) => {
                        const incoming = parseFlagsImport(t);
                        const n = Object.keys(incoming).length;
                        updateFlags((d) => Object.assign(d, incoming));
                        toast.success(`Imported ${plural(n, "flag")}`);
                      })
                      .catch(() => toast.error("That file isn't a flags export."));
                  }}
                />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
      </main>

      <FlagDialog
        request={flagReq}
        flags={flags}
        title={config.title}
        onClose={() => setFlagReq(null)}
        onSave={(keys, tags, comment) => {
          updateFlags((d) => applyFlag(d, keys, tags, comment));
          if (keys.length > 1) setSelection(new Set());
        }}
        onRemove={(keys) => {
          updateFlags((d) => keys.forEach((k) => delete d[k]));
          if (keys.length > 1) setSelection(new Set());
        }}
      />
      <PreviewDialog
        state={preview}
        model={m}
        config={config}
        flags={flags}
        dateMode={settings.dateMode}
        sizeMode={settings.sizeMode}
        onMove={(pos) => setPreview((p) => (p ? { ...p, pos } : p))}
        onClose={() => setPreview(null)}
        onFlag={(k) => openFlag([k])}
        onOpen={openFiles}
      />
      <HelpDialog open={help} onOpenChange={setHelp} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <MapSettingsDialog
        open={mapSettingsOpen}
        onOpenChange={setMapSettingsOpen}
        config={config}
        folders={topNames}
        onHiddenChanged={() => void rescan()}
      />
    </div>
  );
});
