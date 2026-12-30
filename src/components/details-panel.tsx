import { useRef, useState } from "react";
import {
  CheckIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ClipboardCopyIcon,
  CopyIcon,
  EllipsisIcon,
  EyeIcon,
  FileQuestionIcon,
  FlagIcon,
  FolderOpenIcon,
  GlobeIcon,
  PencilIcon,
  SparklesIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
  DownloadIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { IconButton, Keys } from "@/components/keys";
import { PathText } from "@/components/path-text";
import {
  DateText,
  FlagDetail,
  FlagHover,
  NameTip,
  NewChip,
  SectionHeading,
  SizeText,
} from "@/components/bits";
import { FileList } from "@/components/file-list";
import { FolderDescription } from "@/components/folder-description";
import { webUrl } from "@/lib/api";
import type { FlagStatus } from "@/lib/flags";
import { plural, type DateMode, type SizeMode } from "@/lib/format";
import { ancestors, folderKey, groupOf, type Model } from "@/lib/model";
import type { Flags, MapConfig, NewItems } from "@/lib/types";
import { setSettings, useSettings } from "@/lib/settings";
import { cn } from "cn";

export type PanelState =
  | { kind: "folder"; i: number; fileHit?: number }
  | { kind: "flags" }
  | { kind: "new" };

interface Common {
  model: Model;
  config: MapConfig;
  flags: Flags;
  dateMode: DateMode;
  sizeMode: SizeMode;
  onClose: () => void;
  onReveal: (i: number, fileHit?: number) => void;
  onFlag: (keys: string[], preset?: string) => void;
  onCopy: (text: string, what: string) => void;
}

interface Props extends Common {
  panel: PanelState;
  selection: Set<string>;
  flagStatus: FlagStatus;
  newItems: NewItems;
  /** New items at or below each folder. */
  newCount: Int32Array;
  /** Marks keys as seen. A folder key also covers everything inside it. */
  onSeen: (keys: string[]) => void;
  onToggle: (keys: string[], on: boolean) => void;
  onPreview: (j: number, list: number[]) => void;
  onOpen: (path: string, reveal?: boolean) => void;
  onBelow: (i: number, open: boolean) => void;
  onRemoveFlags: (keys: string[]) => void;
  onClearFlags: () => void;
  onImportFlags: (file: File) => void;
  onExportFlags: () => void;
  onCopyFlags: () => void;
  /** Shows an item on the map without leaving the current panel. */
  onLocate: (i: number, fileHit?: number) => void;
  /** Bumped by the keyboard shortcut to edit the open folder's description. */
  describeSeq: number;
}

export const PANEL_WIDTH = 440;
const MIN_WIDTH = 320;
/** Dragging the panel narrower than this closes it. */
const CLOSE_WIDTH = 200;
const maxWidth = () => Math.max(MIN_WIDTH, Math.min(960, window.innerWidth - 160));

/** The panel's left edge. Drag to resize, drag almost fully right to close, double-click to reset. */
function ResizeHandle({
  width,
  onDrag,
  onDone,
}: {
  width: number;
  onDrag: (w: number | null) => void;
  onDone: (w: number) => void;
}) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const raw = (x: number) => (start.current ? start.current.w + start.current.x - x : width);
  const end = (x: number) => {
    if (!start.current) return;
    const w = raw(x);
    start.current = null;
    document.body.classList.remove("cursor-col-resize", "select-none");
    onDrag(null);
    onDone(w);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-valuenow={Math.round(width)}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={maxWidth()}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: width };
        document.body.classList.add("cursor-col-resize", "select-none");
      }}
      onPointerMove={(e) => {
        if (start.current) onDrag(Math.max(0, Math.min(maxWidth(), raw(e.clientX))));
      }}
      onPointerUp={(e) => end(e.clientX)}
      onPointerCancel={(e) => end(e.clientX)}
      onDoubleClick={() => onDone(PANEL_WIDTH)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        if (e.key === "ArrowLeft") onDone(width + step);
        else if (e.key === "ArrowRight") onDone(width - step);
        else return;
        e.preventDefault();
      }}
      className="group/resize absolute top-0 bottom-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none focus-visible:outline-none"
    >
      <div className="bg-primary/60 group-focus-visible/resize:bg-primary absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 opacity-0 transition-opacity group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100 group-active/resize:opacity-100" />
    </div>
  );
}

export function DetailsPanel(props: Props) {
  const { panel, model: m, onClose } = props;
  const { panelWidth } = useSettings();
  const [drag, setDrag] = useState<number | null>(null);
  const width = drag ?? Math.min(panelWidth, maxWidth());
  const closing = drag !== null && drag < CLOSE_WIDTH;
  const title =
    panel.kind === "flags"
      ? `Flags (${Object.keys(props.flags).length})`
      : panel.kind === "new"
        ? `New (${Object.keys(props.newItems).length})`
        : m.name[panel.i];
  return (
    <aside
      aria-label={
        panel.kind === "flags" ? "Flags" : panel.kind === "new" ? "New items" : "Folder details"
      }
      style={{ width }}
      className={cn(
        "bg-background/95 supports-backdrop-filter:bg-background/85 absolute top-0 right-0 bottom-0 z-20 flex max-w-full flex-col border-l shadow-xl backdrop-blur-md animate-in slide-in-from-right-4 fade-in-0 duration-150",
        drag !== null && "overflow-hidden",
        closing && "opacity-50",
      )}
    >
      <ResizeHandle
        width={width}
        onDrag={setDrag}
        onDone={(w) => {
          if (w < CLOSE_WIDTH) onClose();
          else
            setSettings({ panelWidth: Math.round(Math.min(maxWidth(), Math.max(MIN_WIDTH, w))) });
        }}
      />
      <header className="flex items-center gap-2 border-b px-4 py-2.5">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
        <IconButton label="Close panel" keys="esc" onClick={onClose}>
          <XIcon />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {panel.kind === "flags" ? (
          <FlagsList {...props} />
        ) : panel.kind === "new" ? (
          <NewList {...props} />
        ) : (
          <FolderDetails key={panel.i} {...props} i={panel.i} fileHit={panel.fileHit} />
        )}
      </div>
    </aside>
  );
}

function FolderDetails(props: Props & { i: number; fileHit?: number }) {
  const {
    model: m,
    config,
    i,
    flags,
    selection,
    sizeMode,
    dateMode,
    onFlag,
    onReveal,
    onBelow,
    onOpen,
    onCopy,
    onToggle,
    newItems,
    newCount,
    onSeen,
  } = props;
  const { subfoldersOpen } = useSettings();
  const isGroup = !!m.isGroup[i];
  const path = m.path[i];
  const fkey = folderKey(m, i);
  const flag = i > 0 && !isGroup ? flags[fkey] : undefined;
  const g = groupOf(m, i);
  const web = i > 0 && !isGroup ? webUrl(config, path, true) : undefined;
  const area = i > 0 && m.parent[i] === 0 && !isGroup ? config.areas?.[m.name[i]] : undefined;
  const subs = m.kids[i];
  const subKeys = subs.filter((c) => !m.isGroup[c]).map((c) => folderKey(m, c));
  const subPicked = subKeys.filter((k) => selection.has(k)).length;
  const display =
    i === 0
      ? `${config.title} (root)`
      : isGroup
        ? `${m.name[i]} (group)`
        : `${config.title}/${path}`;

  return (
    <div className="flex flex-col gap-4">
      {i === 0 || isGroup ? (
        <p className="text-muted-foreground font-mono text-xs">{display}</p>
      ) : (
        <Breadcrumb model={m} i={i} title={config.title} onReveal={onReveal} />
      )}
      {i > 0 && !isGroup && (
        <div className="flex items-center gap-1">
          <FlagHover flag={flag} hint="">
            <Button
              variant={flag ? "secondary" : "outline"}
              size="sm"
              onClick={() => onFlag([fkey])}
              className={flag ? "text-amber-700 dark:text-amber-300" : ""}
            >
              <FlagIcon className={flag ? "fill-current" : ""} />
              {flag ? "Edit flag" : "Flag folder"}
              <Keys keys="f" />
            </Button>
          </FlagHover>
          <IconButton
            label="Note missing files"
            keys="m"
            variant="outline"
            onClick={() => onFlag([fkey], "Files missing")}
          >
            <FileQuestionIcon />
          </IconButton>
          <span className="flex-1" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label="Open and copy">
                <EllipsisIcon />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onOpen(path)}>
                <FolderOpenIcon /> Open in Finder
              </DropdownMenuItem>
              {web && (
                <DropdownMenuItem asChild>
                  <a href={web} target="_blank" rel="noopener">
                    <GlobeIcon /> Open in OneDrive
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onCopy(`${config.root}/${path}`, "Path")}>
                <CopyIcon /> Copy path
              </DropdownMenuItem>
              {web && (
                <DropdownMenuItem onSelect={() => onCopy(web, "Link")}>
                  <CopyIcon /> Copy OneDrive link
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {subs.length > 0 && <BelowMenu i={i} onBelow={onBelow} />}
        </div>
      )}
      {(i === 0 || isGroup) && subs.length > 0 && (
        <div className="flex justify-end">
          <BelowMenu i={i} onBelow={onBelow} />
        </div>
      )}
      {flag && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/8 p-3">
          <strong className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <FlagIcon className="size-3.5 fill-current" /> Flagged
          </strong>
          <FlagDetail flag={flag} />
        </div>
      )}
      {i > 0 && !isGroup && newCount[i] > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-sky-500/40 bg-sky-500/8 p-3 shadow-[0_0_12px] shadow-sky-400/20">
          <SparklesIcon className="mt-0.5 size-3.5 shrink-0 fill-sky-400 text-sky-600 dark:text-sky-300" />
          <div className="min-w-0 flex-1 text-xs">
            <strong className="font-semibold text-sky-800 dark:text-sky-300">
              {newItems[fkey]
                ? newCount[i] > 1
                  ? `New folder, with ${plural(newCount[i] - 1, "new item")} inside`
                  : "New folder"
                : `${plural(newCount[i], "new item")} in here`}
            </strong>
            {newItems[fkey]?.note && (
              <p className="text-muted-foreground mt-0.5">{newItems[fkey].note}</p>
            )}
          </div>
          <Button variant="ghost" size="xs" onClick={() => onSeen([fkey])}>
            Mark as seen
          </Button>
        </div>
      )}
      <FolderDescription
        mapId={config.id}
        path={i > 0 && !isGroup ? path : ""}
        text={m.desc[i]}
        muted={!!m.faded[i] || isGroup}
        editSeq={props.describeSeq}
      />
      {area?.question && (
        <p className="text-sm">
          <strong>Ask:</strong> <em>{area.question}</em>
        </p>
      )}
      {g > 0 && g !== i && !m.desc[i] && (
        <p className="text-muted-foreground text-sm">Part of “{m.name[g]}”.</p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Files here</dt>
        <dd className="tabular-nums">{m.fileIdx[i].length.toLocaleString("en-GB")}</dd>
        <dt className="text-muted-foreground">Files in total</dt>
        <dd className="tabular-nums">{m.totFiles[i].toLocaleString("en-GB")}</dd>
        <dt className="text-muted-foreground">Subfolders</dt>
        <dd className="tabular-nums">
          {subs.length}
          {m.totFolders[i] > subs.length &&
            ` (${m.totFolders[i].toLocaleString("en-GB")} in total)`}
        </dd>
        <dt className="text-muted-foreground">Total size</dt>
        <dd>
          <SizeText bytes={m.totSize[i]} mode={sizeMode} />
        </dd>
        {m.mtime[i] > 0 && !isGroup && (
          <>
            <dt className="text-muted-foreground">Modified</dt>
            <dd>
              <DateText ms={m.mtime[i]} mode={dateMode} />
            </dd>
          </>
        )}
      </dl>
      {subs.length > 0 && (
        <section aria-labelledby="subs-heading" className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <SectionHeading
              id="subs-heading"
              controls="subs-list"
              open={subfoldersOpen}
              onOpenChange={(o) => setSettings({ subfoldersOpen: o })}
            >
              Subfolders <span className="text-muted-foreground font-normal">({subs.length})</span>
            </SectionHeading>
            {subKeys.length > 0 && (
              <label className="text-muted-foreground ml-auto flex items-center gap-1.5 text-xs">
                <Checkbox
                  checked={
                    subPicked && subPicked === subKeys.length
                      ? true
                      : subPicked
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={(c) => onToggle(subKeys, c === true)}
                  aria-label="Select all subfolders"
                />
                Select all
              </label>
            )}
          </div>
          <ul id="subs-list" hidden={!subfoldersOpen} className="flex flex-col">
            {subs.map((c) => {
              const k = folderKey(m, c);
              const f = m.isGroup[c] ? undefined : flags[k];
              return (
                <li
                  key={c}
                  className={cn(
                    "grid grid-cols-[auto_1fr_auto] items-start gap-2 rounded-md px-1.5 py-1.5",
                    selection.has(k) ? "bg-primary/8" : "hover:bg-muted/60",
                  )}
                >
                  {m.isGroup[c] ? (
                    <span className="w-4" />
                  ) : (
                    <Checkbox
                      className="mt-0.5"
                      checked={selection.has(k)}
                      onCheckedChange={(on) => onToggle([k], on === true)}
                      aria-label={`Select ${m.name[c]}`}
                    />
                  )}
                  <div className="min-w-0">
                    <NameTip name={m.name[c]}>
                      <button
                        type="button"
                        onClick={() => onReveal(c)}
                        className="block max-w-full truncate text-left text-sm font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                      >
                        {m.name[c]}
                      </button>
                    </NameTip>
                    <div className="text-muted-foreground text-xs">
                      {plural(m.totFiles[c], "file")} ·{" "}
                      <SizeText bytes={m.totSize[c]} mode={sizeMode} />
                    </div>
                    {m.desc[c] && (
                      <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                        {m.desc[c]}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!m.isGroup[c] && newCount[c] > 0 && (
                      <NewChip
                        item={newItems[k]}
                        count={newItems[k] && newCount[c] === 1 ? undefined : newCount[c]}
                        name={m.name[c]}
                        onSeen={() => onSeen([k])}
                      />
                    )}
                    {f && (
                      <FlagHover flag={f}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit flag on ${m.name[c]}`}
                          onClick={() => onFlag([k])}
                          className="text-amber-600 dark:text-amber-400"
                        >
                          <FlagIcon className="fill-current" />
                        </Button>
                      </FlagHover>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <FileList
        key={i}
        model={m}
        config={config}
        folder={i}
        fileHit={props.fileHit}
        flags={flags}
        newItems={newItems}
        onSeen={(k) => onSeen([k])}
        selection={selection}
        dateMode={dateMode}
        sizeMode={sizeMode}
        onToggle={onToggle}
        onPreview={props.onPreview}
        onFlag={(k) => onFlag([k])}
        onOpen={onOpen}
        onCopy={onCopy}
      />
      {!subs.length && !m.fileIdx[i].length && (
        <p className="text-muted-foreground text-sm">This folder is empty.</p>
      )}
    </div>
  );
}

/** The folder's full path. Every parent is a link, and long paths wrap instead of being cut off. */
function Breadcrumb({
  model: m,
  i,
  title,
  onReveal,
}: {
  model: Model;
  i: number;
  title: string;
  onReveal: (i: number) => void;
}) {
  const chain = [
    ...ancestors(m, i)
      .filter((a) => a > 0 && !m.isGroup[a])
      .reverse(),
    i,
  ];
  return (
    <nav
      aria-label="Folder path"
      className="text-muted-foreground font-mono text-xs leading-5 break-words"
    >
      <button
        type="button"
        onClick={() => onReveal(0)}
        className="hover:text-foreground hover:underline"
      >
        {title}
      </button>
      {chain.map((c) => (
        <span key={c}>
          <span aria-hidden className="px-0.5 opacity-60">
            /
          </span>
          {c === i ? (
            <span aria-current="page" className="text-foreground">
              {m.name[c]}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onReveal(c)}
              className="hover:text-foreground text-left hover:underline"
            >
              {m.name[c]}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}

function BelowMenu({ i, onBelow }: { i: number; onBelow: (i: number, open: boolean) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="Expand or collapse below">
          <ChevronsUpDownIcon />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onBelow(i, true)}>
          <ChevronsUpDownIcon /> Expand everything below
          <DropdownMenuShortcut>
            <Keys keys="e" />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onBelow(i, false)}>
          <ChevronsDownUpIcon /> Collapse everything below
          <DropdownMenuShortcut>
            <Keys keys="c" />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* Zero width, so the tip wraps to the menu items instead of widening the menu. */}
        <p className="text-muted-foreground w-0 min-w-full px-2 py-1 text-xs">
          Tip: ⌥-click a folder on the map to do the same.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const STATUS: Record<FlagStatus, string> = {
  loading: "Loading flags…",
  saved: "Saved",
  saving: "Saving…",
  error: "Not saved. Check the server is running.",
};

function FlagsList(props: Props) {
  const {
    model: m,
    config,
    flags,
    flagStatus,
    onReveal,
    onFlag,
    onRemoveFlags,
    onClearFlags,
    onImportFlags,
    onExportFlags,
    onCopyFlags,
  } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  const keys = Object.keys(flags).sort((a, b) =>
    a.slice(2).toLowerCase().localeCompare(b.slice(2).toLowerCase()),
  );

  const go = (k: string) => {
    if (k.startsWith("d:")) {
      const i = m.pathIdx.get(k.slice(2));
      if (i !== undefined) onReveal(i);
    } else {
      const j = m.fileByKey.get(k);
      if (j !== undefined) onReveal(m.fFolder[j], j);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        Flags save automatically to this Mac. Copy them and paste them into the chat so the changes
        can be made.
      </p>
      <div className="flex items-center gap-1.5">
        <Button size="sm" disabled={!keys.length} onClick={onCopyFlags}>
          <ClipboardCopyIcon /> Copy all
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label="More flag actions" variant="outline">
              <EllipsisIcon />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
              <UploadIcon /> Import from JSON…
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!keys.length} onSelect={onExportFlags}>
              <DownloadIcon /> Export as JSON
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <IconButton label="Clear all flags" variant="outline" disabled={!keys.length}>
              <Trash2Icon />
            </IconButton>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove all {keys.length} flags?</AlertDialogTitle>
              <AlertDialogDescription>
                This can't be undone. Export them first if you might need them.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onClearFlags}>
                Remove all
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <span
          className={cn(
            "ml-auto text-xs",
            flagStatus === "error" ? "text-destructive" : "text-muted-foreground",
          )}
          role="status"
          aria-live="polite"
        >
          {STATUS[flagStatus]}
        </span>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportFlags(f);
            e.target.value = "";
          }}
        />
      </div>
      {!keys.length && (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          No flags yet. Open a folder and use the flag button next to a file, or flag the folder
          itself.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {keys.map((k) => {
          const f = flags[k];
          const p = k.slice(2);
          const name = p.slice(p.lastIndexOf("/") + 1) || config.title;
          const exists = k.startsWith("d:") ? m.pathIdx.has(p) : m.fileByKey.has(k);
          return (
            <li key={k} className="flex flex-col gap-1.5 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                  {k.startsWith("d:") ? "Folder" : "File"}
                </span>
                <NameTip name={name}>
                  <button
                    type="button"
                    disabled={!exists}
                    onClick={() => go(k)}
                    className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline focus-visible:underline focus-visible:outline-none disabled:no-underline"
                  >
                    {name}
                  </button>
                </NameTip>
                {!exists && <span className="text-muted-foreground text-xs">Not in this map</span>}
                <IconButton label="Edit flag" side="left" onClick={() => onFlag([k])}>
                  <PencilIcon />
                </IconButton>
                <IconButton label="Remove flag" side="left" onClick={() => onRemoveFlags([k])}>
                  <XIcon />
                </IconButton>
              </div>
              <PathText
                path={`${config.title}/${p}`}
                className="text-muted-foreground font-mono text-xs"
              />
              <FlagDetail flag={f} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Everything marked as new, grouped by area, to step through and mark as seen one by one. */
function NewList(props: Props) {
  const {
    model: m,
    config,
    flags,
    newItems,
    newCount,
    onSeen,
    onFlag,
    onLocate,
    onReveal,
    onPreview,
  } = props;
  const [active, setActive] = useState<string | null>(null);
  const keys = Object.keys(newItems).sort((a, b) =>
    a.slice(2).localeCompare(b.slice(2), "en-GB", { numeric: true }),
  );
  // Previewing a file steps through the other new files with the arrow keys.
  const files = keys.flatMap((k) => {
    const j = m.fileByKey.get(k);
    return j === undefined ? [] : [j];
  });
  const groups = new Map<string, string[]>();
  for (const k of keys) {
    const area = k.slice(2).split("/")[0];
    groups.set(area, [...(groups.get(area) ?? []), k]);
  }

  const locate = (k: string) => {
    setActive(k);
    if (k.startsWith("d:")) {
      const i = m.pathIdx.get(k.slice(2));
      if (i !== undefined) onLocate(i);
    } else {
      const j = m.fileByKey.get(k);
      if (j !== undefined) onLocate(m.fFolder[j], j);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        Things added or moved recently. Click one to find it on the map, then mark it as seen when
        you've checked it.
      </p>
      <div className="flex items-center gap-1.5">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="outline" disabled={!keys.length}>
              <CheckIcon /> Mark all as seen
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Mark all {keys.length} items as seen?</AlertDialogTitle>
              <AlertDialogDescription>
                Their markers disappear from the map. This can't be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => onSeen(keys)}>Mark all as seen</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {!keys.length && (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          Nothing new. You've seen everything.
        </p>
      )}
      {[...groups].map(([area, ks]) => (
        <section key={area} aria-label={area} className="flex flex-col gap-1.5">
          <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold">
            {area} <span className="font-normal">({ks.length})</span>
          </h3>
          <ul className="flex flex-col gap-1.5">
            {ks.map((k) => {
              const p = k.slice(2);
              const name = p.slice(p.lastIndexOf("/") + 1);
              const parent = p.slice(0, Math.max(0, p.lastIndexOf("/")));
              const isDir = k.startsWith("d:");
              const i = isDir ? m.pathIdx.get(p) : undefined;
              const j = isDir ? undefined : m.fileByKey.get(k);
              const exists = isDir ? i !== undefined : j !== undefined;
              const flag = flags[k];
              const inside = i !== undefined ? newCount[i] - 1 : 0;
              return (
                <li
                  key={k}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border p-2.5",
                    k === active && "border-sky-500/60 bg-sky-500/8",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                      {isDir ? "Folder" : "File"}
                    </span>
                    <NameTip name={name}>
                      <button
                        type="button"
                        disabled={!exists}
                        onClick={() => locate(k)}
                        className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline focus-visible:underline focus-visible:outline-none disabled:no-underline"
                      >
                        {name}
                      </button>
                    </NameTip>
                    {!exists && (
                      <span className="text-muted-foreground text-xs">Not in this map</span>
                    )}
                    {j !== undefined && (
                      <IconButton
                        label="Preview"
                        side="left"
                        onClick={() => (setActive(k), onPreview(j, files))}
                      >
                        <EyeIcon />
                      </IconButton>
                    )}
                    {i !== undefined && (
                      <IconButton label="Open folder" side="left" onClick={() => onReveal(i)}>
                        <FolderOpenIcon />
                      </IconButton>
                    )}
                    {exists && (
                      <IconButton
                        label={flag ? "Edit flag" : "Flag"}
                        side="left"
                        onClick={() => (setActive(k), onFlag([k]))}
                        className={flag ? "text-amber-600 dark:text-amber-400" : undefined}
                      >
                        <FlagIcon className={flag ? "fill-current" : undefined} />
                      </IconButton>
                    )}
                    <IconButton
                      label={inside > 0 ? `Mark as seen, with ${inside} inside` : "Mark as seen"}
                      side="left"
                      onClick={() => onSeen([k])}
                    >
                      <CheckIcon />
                    </IconButton>
                  </div>
                  {parent && (
                    <PathText
                      path={`${config.title}/${parent}`}
                      className="text-muted-foreground font-mono text-xs"
                    />
                  )}
                  {newItems[k].note && (
                    <p className="text-muted-foreground text-xs">{newItems[k].note}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
