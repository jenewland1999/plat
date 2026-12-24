import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  FileArchiveIcon,
  FolderIcon,
  LoaderIcon,
  LockIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PathText } from "@/components/path-text";
import { DateText, SizeText } from "@/components/bits";
import { api, urls } from "@/lib/api";
import { NATIVE_VIDEO, previewKind, typeColour } from "@/lib/file-types";
import { formatSize, type DateMode, type SizeMode } from "@/lib/format";
import { extOf } from "@/lib/model";
import type { ZipEntry } from "@/lib/types";

const OfficeViewer = lazy(() => import("./office-viewer"));

export type Source =
  | { from: "file"; mapId: string; path: string; name: string }
  | { from: "zip"; mapId: string; path: string; entry: string; name: string };

export interface ViewerContext {
  dateMode: DateMode;
  sizeMode: SizeMode;
  /** Opens the file in its default Mac app. Only for files on disk. */
  openInApp?: () => void;
  webUrl?: string;
}

function rawUrl(s: Source) {
  return s.from === "file" ? urls.file(s.mapId, s.path) : urls.zipEntry(s.mapId, s.path, s.entry);
}

export function TypeBadge({ name, className = "" }: { name: string; className?: string }) {
  const e = extOf(name);
  return (
    <span
      className={`inline-flex h-5 min-w-9 shrink-0 items-center justify-center rounded px-1 font-mono text-[10px] font-bold tracking-wide text-white ${className}`}
      style={{ background: typeColour(e) }}
      aria-hidden
    >
      {(e || "file").slice(0, 5).toUpperCase()}
    </span>
  );
}

function Centre({ children }: { children: ReactNode }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 p-8 text-center text-sm">
      {children}
    </div>
  );
}

function Loading({ label = "Loading preview…" }: { label?: string }) {
  return (
    <Centre>
      <LoaderIcon className="text-muted-foreground size-5 animate-spin" />
      <p className="text-muted-foreground" role="status">
        {label}
      </p>
    </Centre>
  );
}

function Unsupported({
  source,
  ctx,
  reason,
}: {
  source: Source;
  ctx: ViewerContext;
  reason?: string;
}) {
  return (
    <Centre>
      <TypeBadge name={source.name} className="h-8 min-w-14 text-xs" />
      <p>
        {reason ??
          `This browser can't preview ${extOf(source.name) ? `.${extOf(source.name)} files` : "this file"} here.`}
      </p>
      <div className="flex gap-2">
        {ctx.openInApp && (
          <Button onClick={ctx.openInApp}>
            <ExternalLinkIcon /> Open in app
          </Button>
        )}
        {ctx.webUrl && (
          <Button variant="outline" asChild>
            <a href={ctx.webUrl} target="_blank" rel="noopener">
              Open in OneDrive
            </a>
          </Button>
        )}
      </div>
    </Centre>
  );
}

class Boundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Shows any file, picking the right viewer from its type. */
export function FileViewer({ source, ctx }: { source: Source; ctx: ViewerContext }) {
  const kind = previewKind(source.name);
  const url = rawUrl(source);
  const fallback =
    source.from === "file" ? (
      <QuickLook source={source} ctx={ctx} />
    ) : (
      <Unsupported source={source} ctx={ctx} />
    );
  switch (kind) {
    case "secret":
      return (
        <Centre>
          <LockIcon className="text-muted-foreground size-6" />
          <p>Previews of .env files are turned off, so secrets stay unread.</p>
        </Centre>
      );
    case "pdf":
      return (
        <iframe
          key={url}
          title={`Preview of ${source.name}`}
          src={url}
          className="size-full border-0 bg-white"
        />
      );
    case "image":
      return <ImageViewer key={url} url={url} name={source.name} fallback={fallback} />;
    case "audio":
      return (
        <Centre>
          <TypeBadge name={source.name} className="h-8 min-w-14 text-xs" />
          <audio
            key={url}
            controls
            autoPlay={false}
            preload="metadata"
            src={url}
            className="w-full max-w-xl"
          />
        </Centre>
      );
    case "video":
      return <VideoViewer key={url} source={source} ctx={ctx} />;
    case "docx":
    case "xlsx":
    case "pptx":
      return (
        <Boundary key={url} fallback={fallback}>
          <OfficeLoader url={url} kind={kind} name={source.name} fallback={fallback} />
        </Boundary>
      );
    case "zip":
      return source.from === "file" ? (
        <ZipViewer key={url} source={source} ctx={ctx} />
      ) : (
        <Unsupported
          source={source}
          ctx={ctx}
          reason="Open the outer zip's entries one level at a time."
        />
      );
    case "csv":
    case "text":
      return <TextViewer key={url} source={source} csv={kind === "csv"} />;
    default:
      return fallback;
  }
}

function ImageViewer({ url, name, fallback }: { url: string; name: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <div className="flex size-full items-center justify-center overflow-auto bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-size-[16px_16px] p-4">
      <img
        src={url}
        alt={`Preview of ${name}`}
        className="max-h-full max-w-full object-contain shadow-sm"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function QuickLook({
  source,
  ctx,
}: {
  source: Extract<Source, { from: "file" }>;
  ctx: ViewerContext;
}) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const url = urls.thumb(source.mapId, source.path);
  if (state === "error") return <Unsupported source={source} ctx={ctx} />;
  return (
    <div className="relative flex size-full flex-col items-center justify-center gap-2 overflow-auto p-4">
      {state === "loading" && (
        <div className="absolute inset-0">
          <Loading label="Rendering a Quick Look preview…" />
        </div>
      )}
      <img
        src={url}
        alt={`Quick Look preview of ${source.name}`}
        className={`max-h-full max-w-full object-contain shadow-md ${state === "loading" ? "opacity-0" : ""}`}
        onLoad={() => setState("ok")}
        onError={() => setState("error")}
      />
      {state === "ok" && (
        <p className="text-muted-foreground text-xs">
          Quick Look preview. Some pages or sheets may not show. Open the file to see all of it.
        </p>
      )}
    </div>
  );
}

function OfficeLoader({
  url,
  kind,
  name,
  fallback,
}: {
  url: string;
  kind: "docx" | "xlsx" | "pptx";
  name: string;
  fallback: ReactNode;
}) {
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    fetch(url, { signal: ac.signal })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(setBytes)
      .catch((e) => !ac.signal.aborted && (console.error(e), setFailed(true)));
    return () => ac.abort();
  }, [url]);
  if (failed) return <>{fallback}</>;
  if (!bytes) return <Loading />;
  return (
    <div className="office-preview size-full overflow-hidden bg-white text-black" data-office>
      <Suspense fallback={<Loading label="Starting the Office viewer…" />}>
        <OfficeViewer kind={kind} bytes={bytes} name={name} />
      </Suspense>
    </div>
  );
}

function parseCsv(text: string, sep: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length && rows.length < 1000; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

function TextViewer({ source, csv }: { source: Source; csv: boolean }) {
  const url = rawUrl(source);
  const [data, setData] = useState<{ text: string; truncated: boolean } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    const load =
      source.from === "file"
        ? api.text(urls.text(source.mapId, source.path))
        : fetch(rawUrl(source), { signal: ac.signal }).then(async (r) => {
            if (!r.ok) throw new Error(`Request failed (${r.status})`);
            const t = await r.text();
            return { text: t.slice(0, 1024 * 1024), truncated: t.length > 1024 * 1024 };
          });
    load
      .then((d) => !ac.signal.aborted && setData(d))
      .catch((e: Error) => !ac.signal.aborted && setError(e.message));
    return () => ac.abort();
    // `url` identifies the source.
  }, [url]); // oxlint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(
    () =>
      csv && data
        ? parseCsv(
            data.text,
            extOf(source.name) === "tsv"
              ? "\t"
              : data.text.split("\n")[0].includes(";") && !data.text.split("\n")[0].includes(",")
                ? ";"
                : ",",
          )
        : null,
    [csv, data, source.name],
  );
  if (error) return <Centre>{error}</Centre>;
  if (!data) return <Loading />;
  const note = data.truncated ? (
    <p className="text-muted-foreground border-t px-4 py-2 text-xs">Showing the first 1 MB.</p>
  ) : rows && rows.length >= 1000 ? (
    <p className="text-muted-foreground border-t px-4 py-2 text-xs">
      Showing the first 1,000 rows.
    </p>
  ) : null;
  if (rows)
    return (
      <div className="flex size-full flex-col">
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-max min-w-full border-collapse text-xs">
            <thead className="bg-muted sticky top-0">
              <tr>
                {rows[0]?.map((h, n) => (
                  <th
                    key={n}
                    className="border px-2 py-1 text-left font-semibold whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((r, n) => (
                <tr key={n} className="even:bg-muted/40">
                  {r.map((c, m) => (
                    <td key={m} className="max-w-md truncate border px-2 py-1 whitespace-nowrap">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {note}
      </div>
    );
  return (
    <div className="flex size-full flex-col">
      <pre className="min-h-0 flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
        {data.text}
      </pre>
      {note}
    </div>
  );
}

const COPY_VIDEO = new Set(["h264", "hevc", "av1", "vp9"]);

function fmtTime(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return (
    (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(sec).padStart(2, "0")
  );
}

/**
 * Plays video in the most direct way that works:
 * the file itself, then a cached remux to MP4, then a live transcode that restarts to seek.
 */
function VideoViewer({ source, ctx }: { source: Source; ctx: ViewerContext }) {
  const native = NATIVE_VIDEO.has(extOf(source.name)) || source.from === "zip";
  const [mode, setMode] = useState<"direct" | "remux" | "transcode" | "probing" | "failed">(
    native ? "direct" : "probing",
  );
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const probe = () => {
    if (source.from !== "file") return setMode("failed");
    setMode("probing");
    api
      .probe(source.mapId, source.path)
      .then((info) => {
        setDuration(info.duration ?? 0);
        if (!info.video) setMode("failed");
        else setMode(COPY_VIDEO.has(info.video) ? "remux" : "transcode");
      })
      .catch(() => setMode("failed"));
  };

  useEffect(() => {
    if (!native) probe();
    // Probe once per source.
  }, []); // oxlint-disable-line react-hooks/exhaustive-deps

  if (mode === "failed")
    return <Unsupported source={source} ctx={ctx} reason="This video couldn't be played here." />;
  if (mode === "probing") return <Loading label="Checking the video…" />;

  const src =
    mode === "direct"
      ? rawUrl(source)
      : source.from === "file"
        ? urls.video(
            source.mapId,
            source.path,
            mode === "transcode" ? "transcode" : undefined,
            mode === "transcode" ? start : undefined,
          )
        : "";

  return (
    <div className="relative flex size-full flex-col bg-black">
      {!ready && (
        <div className="absolute inset-0 z-10 text-white">
          <Loading
            label={
              mode === "remux"
                ? "Preparing the video. Large files take a moment the first time…"
                : mode === "transcode"
                  ? "Converting the video as it plays…"
                  : "Loading video…"
            }
          />
        </div>
      )}
      <video
        ref={videoRef}
        key={src}
        src={src}
        controls
        autoPlay={mode === "transcode" && start > 0}
        preload="metadata"
        className="min-h-0 flex-1"
        onLoadedData={() => setReady(true)}
        onCanPlay={() => setReady(true)}
        onTimeUpdate={(e) => mode === "transcode" && setNow(start + e.currentTarget.currentTime)}
        onError={() => {
          setReady(false);
          if (mode === "direct") probe();
          else if (mode === "remux") setMode("transcode");
          else setMode("failed");
        }}
      />
      {mode === "transcode" && duration > 0 && (
        <div className="flex items-center gap-3 bg-black px-4 py-2 text-xs text-white/80">
          <span className="tabular-nums">{fmtTime(now)}</span>
          <input
            type="range"
            min={0}
            max={Math.floor(duration)}
            step={1}
            value={Math.floor(now)}
            aria-label="Jump to time"
            className="flex-1 accent-white"
            onChange={(e) => setNow(Number(e.target.value))}
            onPointerUp={(e) => (
              setReady(false),
              setStart(Number((e.target as HTMLInputElement).value))
            )}
            onKeyUp={(e) => (
              setReady(false),
              setStart(Number((e.target as HTMLInputElement).value))
            )}
          />
          <span className="tabular-nums">{fmtTime(duration)}</span>
          <span className="text-white/60">Converted live. Use this bar to jump.</span>
        </div>
      )}
    </div>
  );
}

function ZipViewer({
  source,
  ctx,
}: {
  source: Extract<Source, { from: "file" }>;
  ctx: ViewerContext;
}) {
  const [data, setData] = useState<{ entries: ZipEntry[]; truncated: boolean } | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<ZipEntry | null>(null);
  const [filter, setFilter] = useState("");
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    api.zip(source.mapId, source.path).then(setData, (e: Error) => setError(e.message));
  }, [source.mapId, source.path]);
  useEffect(() => {
    if (open) backRef.current?.focus();
  }, [open]);
  if (error) return <Centre>{error}</Centre>;
  if (!data) return <Loading label="Reading the zip…" />;
  if (open)
    return (
      <div className="flex size-full flex-col">
        <div className="flex items-center gap-2 border-b px-3 py-1.5 text-sm">
          <Button
            ref={backRef}
            data-zip-back
            variant="ghost"
            size="sm"
            onClick={() => setOpen(null)}
          >
            <ArrowLeftIcon /> Back to zip
          </Button>
          <TypeBadge name={open.name} />
          <PathText path={open.name} className="flex-1 font-mono text-xs" />
          <span className="text-muted-foreground text-xs">
            {formatSize(open.size, ctx.sizeMode)}
          </span>
        </div>
        <div className="min-h-0 flex-1">
          <FileViewer
            source={{
              from: "zip",
              mapId: source.mapId,
              path: source.path,
              entry: open.name,
              name: open.name.split("/").pop() ?? open.name,
            }}
            ctx={{ ...ctx, openInApp: undefined, webUrl: undefined }}
          />
        </div>
      </div>
    );
  const junk = (n: string) => n.startsWith("__MACOSX/") || /(^|\/)(\._[^/]*|\.DS_Store)$/.test(n);
  const files = data.entries.filter(
    (e) =>
      !e.dir && !junk(e.name) && (!filter || e.name.toLowerCase().includes(filter.toLowerCase())),
  );
  const total = data.entries.filter((e) => !e.dir && !junk(e.name));
  return (
    <div className="flex size-full flex-col">
      <div className="flex items-center gap-3 border-b px-4 py-2 text-sm">
        <FileArchiveIcon className="text-muted-foreground size-4" />
        <span>
          {total.length.toLocaleString("en-GB")} files ·{" "}
          {formatSize(
            total.reduce((a, e) => a + e.size, 0),
            ctx.sizeMode,
          )}{" "}
          uncompressed
          {data.truncated && " (first entries only)"}
        </span>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter entries"
          aria-label="Filter zip entries"
          className="ml-auto h-7 w-56 rounded-md border bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>
      <ul className="min-h-0 flex-1 overflow-auto p-1.5 text-sm" aria-label="Zip contents">
        {files.map((e) => {
          const parts = e.name.split("/");
          const name = parts.pop()!;
          return (
            <li key={e.name}>
              <button
                type="button"
                disabled={e.encrypted}
                onClick={() => setOpen(e)}
                className="hover:bg-muted focus-visible:bg-muted grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none disabled:opacity-50"
              >
                <TypeBadge name={name} />
                <span className="min-w-0">
                  <span className="block truncate">{name}</span>
                  {parts.length > 0 && (
                    <span className="text-muted-foreground flex items-center gap-1 text-xs">
                      <FolderIcon className="size-3 shrink-0" />
                      <PathText path={parts.join("/")} className="font-mono" />
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground text-xs">
                  <SizeText bytes={e.size} mode={ctx.sizeMode} />
                </span>
                <span className="text-muted-foreground w-28 text-right text-xs">
                  {e.encrypted ? "Encrypted" : <DateText ms={e.modified} mode={ctx.dateMode} />}
                </span>
              </button>
            </li>
          );
        })}
        {!files.length && (
          <li className="text-muted-foreground p-4 text-center">No entries match.</li>
        )}
      </ul>
    </div>
  );
}
