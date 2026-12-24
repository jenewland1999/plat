import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, ChevronRightIcon, LoaderIcon, LockIcon, SearchIcon } from "lucide-react";
import { IconButton } from "@/components/keys";
import { FileIcon } from "@/components/file-icon";
import { PathText } from "@/components/path-text";
import { DateText, SizeText } from "@/components/bits";
import { api } from "@/lib/api";
import { formatSize, plural } from "@/lib/format";
import type { ZipEntry } from "@/lib/types";
import { cn } from "cn";
import type { Source, ViewerContext } from "./viewers";

/** macOS adds these to zips. They are never useful to browse. */
const junk = (n: string) => n.startsWith("__MACOSX/") || /(^|\/)(\._[^/]*|\.DS_Store)$/.test(n);

interface Folder {
  name: string;
  path: string;
  files: number;
  size: number;
  modified: number;
}

/** Lists the folders and files directly inside `dir`. Folders without their own entry are inferred from file paths. */
function listDir(entries: ZipEntry[], dir: string) {
  const folders = new Map<string, Folder>();
  const files: ZipEntry[] = [];
  for (const e of entries) {
    if (!e.name.startsWith(dir) || e.name === dir) continue;
    const rest = e.name.slice(dir.length);
    const slash = rest.indexOf("/");
    if (slash === -1) {
      if (!e.dir) files.push(e);
      continue;
    }
    const name = rest.slice(0, slash);
    const f = folders.get(name) ?? { name, path: `${dir}${name}/`, files: 0, size: 0, modified: 0 };
    if (!e.dir) {
      f.files++;
      f.size += e.size;
    }
    f.modified = Math.max(f.modified, e.modified);
    folders.set(name, f);
  }
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, "en-GB", { numeric: true });
  return {
    folders: [...folders.values()].sort(byName),
    files: files.sort((a, b) => byName({ name: a.name }, { name: b.name })),
  };
}

const baseName = (p: string) => p.replace(/\/$/, "").split("/").pop() ?? p;

interface Props {
  source: Extract<Source, { from: "file" }>;
  ctx: ViewerContext;
  /** Renders a file from inside the zip. */
  renderEntry: (source: Source) => React.ReactNode;
}

/** Browses a zip like a folder: open folders, go back up with the breadcrumb or Escape, and preview files. */
export function ZipViewer({ source, ctx, renderEntry }: Props) {
  const [data, setData] = useState<{ entries: ZipEntry[]; truncated: boolean } | null>(null);
  const [error, setError] = useState("");
  const [dir, setDir] = useState("");
  const [open, setOpen] = useState<ZipEntry | null>(null);
  const [filter, setFilter] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const cameFrom = useRef<string | null>(null);

  useEffect(() => {
    api.zip(source.mapId, source.path).then(
      (d) => setData({ ...d, entries: d.entries.filter((e) => !junk(e.name)) }),
      (e: Error) => setError(e.message),
    );
  }, [source.mapId, source.path]);

  // Keep keyboard focus in a sensible place after moving between folders.
  useEffect(() => {
    if (open) backRef.current?.focus();
    else {
      const target = cameFrom.current
        ? listRef.current?.querySelector<HTMLButtonElement>(
            `[data-path="${CSS.escape(cameFrom.current)}"]`,
          )
        : null;
      (target || listRef.current?.querySelector<HTMLButtonElement>("button"))?.focus({
        preventScroll: !target,
      });
      target?.scrollIntoView({ block: "nearest" });
    }
  }, [dir, open]);

  const view = useMemo(() => (data ? listDir(data.entries, dir) : null), [data, dir]);
  const matches = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!data || !q) return null;
    return data.entries.filter((e) => !e.dir && e.name.toLowerCase().includes(q));
  }, [data, filter]);

  if (error) return <p className="text-muted-foreground p-8 text-center text-sm">{error}</p>;
  if (!data || !view)
    return (
      <div
        className="text-muted-foreground flex size-full items-center justify-center gap-2 text-sm"
        role="status"
      >
        <LoaderIcon className="size-4 animate-spin" /> Reading the zip…
      </div>
    );

  const up = () => {
    if (open) {
      cameFrom.current = open.name;
      setOpen(null);
      return;
    }
    cameFrom.current = dir;
    setDir(dir.replace(/[^/]+\/$/, ""));
  };
  const goto = (path: string) => {
    cameFrom.current = null;
    setOpen(null);
    setFilter("");
    setDir(path);
  };

  const crumbs = (open ? open.name : dir).split("/").filter(Boolean);
  const allFiles = data.entries.filter((e) => !e.dir);
  const zipName = baseName(source.path);

  return (
    <div className="flex size-full flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-1.5">
        {(open || dir) && (
          <IconButton
            ref={backRef}
            data-zip-back
            label={open ? "Back to the folder" : "Up one folder"}
            keys="esc"
            onClick={up}
          >
            <ArrowLeftIcon />
          </IconButton>
        )}
        <nav
          aria-label="Location in zip"
          className="flex min-w-0 flex-1 items-center gap-0.5 text-sm"
        >
          <button
            type="button"
            onClick={() => goto("")}
            className={cn(
              "hover:bg-muted shrink-0 rounded px-1.5 py-0.5",
              !crumbs.length && "font-medium",
            )}
          >
            {zipName}
          </button>
          {crumbs.map((c, n) => {
            const last = n === crumbs.length - 1;
            const path = crumbs.slice(0, n + 1).join("/") + "/";
            return (
              <span
                key={path}
                className={cn("flex items-center gap-0.5", last ? "min-w-0" : "shrink-0")}
              >
                <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0" />
                {last ? (
                  <span aria-current="page" className="truncate px-1.5 py-0.5 font-medium">
                    {c}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => goto(path)}
                    className="hover:bg-muted max-w-40 truncate rounded px-1.5 py-0.5"
                  >
                    {c}
                  </button>
                )}
              </span>
            );
          })}
        </nav>
        {open ? (
          <span className="text-muted-foreground shrink-0 text-xs">
            <SizeText bytes={open.size} mode={ctx.sizeMode} />
          </span>
        ) : (
          <>
            <span className="text-muted-foreground hidden shrink-0 text-xs md:inline">
              {plural(allFiles.length, "file")} ·{" "}
              {formatSize(
                allFiles.reduce((a, e) => a + e.size, 0),
                ctx.sizeMode,
              )}{" "}
              unzipped
              {data.truncated && " (first entries only)"}
            </span>
            <label className="relative shrink-0">
              <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search this zip"
                aria-label="Search this zip"
                className="focus-visible:ring-ring/50 h-7 w-52 rounded-md border bg-transparent pr-2 pl-7 text-xs outline-none focus-visible:ring-2"
              />
            </label>
          </>
        )}
      </div>
      {open ? (
        <div className="min-h-0 flex-1">
          {renderEntry({
            from: "zip",
            mapId: source.mapId,
            path: source.path,
            entry: open.name,
            name: baseName(open.name),
          })}
        </div>
      ) : (
        <ul
          ref={listRef}
          className="min-h-0 flex-1 overflow-auto p-1.5 text-sm"
          aria-label={matches ? "Search results" : "Folder contents"}
        >
          {matches ? (
            <>
              {matches.map((e) => (
                <EntryRow key={e.name} entry={e} ctx={ctx} showPath onOpen={() => setOpen(e)} />
              ))}
              {!matches.length && (
                <li className="text-muted-foreground p-4 text-center">
                  Nothing in this zip matches.
                </li>
              )}
            </>
          ) : (
            <>
              {view.folders.map((f) => (
                <li key={f.path}>
                  <button
                    type="button"
                    data-path={f.path}
                    onClick={() => goto(f.path)}
                    className={rowClass}
                  >
                    <FileIcon name={f.name} folder />
                    <span className="min-w-0 truncate">{f.name}</span>
                    <span className="text-muted-foreground text-xs">{plural(f.files, "file")}</span>
                    <span className="text-muted-foreground w-28 text-right text-xs">
                      {f.modified > 0 && <DateText ms={f.modified} mode={ctx.dateMode} />}
                    </span>
                  </button>
                </li>
              ))}
              {view.files.map((e) => (
                <EntryRow key={e.name} entry={e} ctx={ctx} onOpen={() => setOpen(e)} />
              ))}
              {!view.folders.length && !view.files.length && (
                <li className="text-muted-foreground p-4 text-center">This folder is empty.</li>
              )}
            </>
          )}
        </ul>
      )}
    </div>
  );
}

const rowClass =
  "hover:bg-muted focus-visible:bg-muted grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none disabled:opacity-50";

function EntryRow({
  entry: e,
  ctx,
  showPath,
  onOpen,
}: {
  entry: ZipEntry;
  ctx: ViewerContext;
  showPath?: boolean;
  onOpen: () => void;
}) {
  const parts = e.name.split("/");
  const name = parts.pop()!;
  return (
    <li>
      <button
        type="button"
        data-path={e.name}
        disabled={e.encrypted}
        onClick={onOpen}
        className={rowClass}
      >
        <FileIcon name={name} />
        <span className="min-w-0">
          <span className="block truncate">{name}</span>
          {showPath && parts.length > 0 && (
            <PathText path={parts.join("/")} className="text-muted-foreground font-mono text-xs" />
          )}
        </span>
        <span className="text-muted-foreground text-xs">
          <SizeText bytes={e.size} mode={ctx.sizeMode} />
        </span>
        <span className="text-muted-foreground w-28 text-right text-xs">
          {e.encrypted ? (
            <span className="inline-flex items-center gap-1">
              <LockIcon className="size-3" /> Encrypted
            </span>
          ) : (
            <DateText ms={e.modified} mode={ctx.dateMode} />
          )}
        </span>
      </button>
    </li>
  );
}
