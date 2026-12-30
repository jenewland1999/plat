import {
  Component,
  lazy,
  useCallback,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ExternalLinkIcon,
  FileTextIcon,
  FolderSearchIcon,
  LoaderIcon,
  LockIcon,
  BookOpenIcon,
  CodeIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Keys } from "@/components/keys";
import { langForExt } from "@/lib/highlight";
import { setSettings, useSettings } from "@/lib/settings";
import { api, urls } from "@/lib/api";
import { NATIVE_VIDEO, previewKind } from "@/lib/file-types";
import { FileIcon } from "@/components/file-icon";
import { ZipViewer } from "./zip-viewer";
import type { DateMode, SizeMode } from "@/lib/format";
import { extOf } from "@/lib/model";
import { fileManager, hasQuickLook } from "@/lib/platform";

const OfficeViewer = lazy(() => import("./office-viewer"));
const MarkdownView = lazy(() => import("./markdown-view"));
const EmailViewer = lazy(() => import("./email-viewer"));
const LazyCode = lazy(() => import("./markdown-view").then((m) => ({ default: m.CodeBlock })));

type OfficeFont = { family: string; src: string; weight: number; style: "normal" | "italic" };

export type Source =
  | { from: "file"; mapId: string; path: string; name: string }
  | { from: "zip"; mapId: string; path: string; entry: string; name: string };

export interface ViewerContext {
  dateMode: DateMode;
  sizeMode: SizeMode;
  /** Opens the file in its default app. Only for files on disk. */
  openInApp?: () => void;
  /** Shows the file in the file manager. Only for files on disk. */
  showInFinder?: () => void;
  webUrl?: string;
}

function rawUrl(s: Source) {
  return s.from === "file" ? urls.file(s.mapId, s.path) : urls.zipEntry(s.mapId, s.path, s.entry);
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

function typeName(name: string) {
  return extOf(name) ? `.${extOf(name)} files` : "this file";
}

function Unsupported({
  source,
  ctx,
  reason,
  detail,
  actions,
}: {
  source: Source;
  ctx: ViewerContext;
  reason?: string;
  detail?: string;
  /** Extra buttons, shown first. */
  actions?: ReactNode;
}) {
  return (
    <Centre>
      <FileIcon name={source.name} size="lg" />
      <p>{reason ?? `This browser can't preview ${typeName(source.name)} here.`}</p>
      {detail && <p className="text-muted-foreground max-w-md text-xs">{detail}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        {actions}
        {ctx.showInFinder && (
          <Button variant={actions ? "outline" : "default"} onClick={ctx.showInFinder}>
            <FolderSearchIcon /> Show in {fileManager}
          </Button>
        )}
        {ctx.openInApp && (
          <Button variant="outline" onClick={ctx.openInApp}>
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
    source.from === "file" && hasQuickLook ? (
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
          <FileIcon name={source.name} size="lg" />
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
          <OfficeLoader
            url={url}
            fontsUrl={urls.officeFonts(
              source.mapId,
              source.path,
              source.from === "zip" ? source.entry : undefined,
            )}
            kind={kind}
            name={source.name}
            fallback={fallback}
          />
        </Boundary>
      );
    case "zip":
      return source.from === "file" ? (
        <ZipViewer
          key={url}
          source={source}
          ctx={ctx}
          renderEntry={(entry) => (
            <FileViewer
              source={entry}
              ctx={{ ...ctx, openInApp: undefined, showInFinder: undefined, webUrl: undefined }}
            />
          )}
        />
      ) : (
        <Unsupported
          source={source}
          ctx={ctx}
          reason="Open the outer zip's entries one level at a time."
        />
      );
    case "excalidraw":
      return source.from === "file" ? (
        <DrawingViewer key={url} source={source} ctx={ctx} />
      ) : (
        <Unsupported
          source={source}
          ctx={ctx}
          reason="Excalidraw drawings can't be previewed inside a zip."
        />
      );
    case "email":
      return <EmailLoader key={url} url={url} name={source.name} fallback={fallback} />;
    case "csv":
    case "text":
    case "markdown":
      return <TextViewer key={url} source={source} kind={kind} />;
    default:
      return source.from === "file" ? (
        <UnknownViewer key={url} source={source} ctx={ctx} />
      ) : (
        <Unsupported
          source={source}
          ctx={ctx}
          reason={`${typeName(source.name)} can't be previewed inside a zip.`}
        />
      );
  }
}

/**
 * For files with no viewer of their own. Checks the file first, so types Quick Look can't
 * render fail fast instead of waiting for it. Text can still be shown as text.
 */
function UnknownViewer({
  source,
  ctx,
}: {
  source: Extract<Source, { from: "file" }>;
  ctx: ViewerContext;
}) {
  type Info = Awaited<ReturnType<typeof api.sniff>>;
  const [info, setInfo] = useState<Info | "error" | null>(null);
  const [asText, setAsText] = useState(false);
  useEffect(() => {
    let live = true;
    api.sniff(source.mapId, source.path).then(
      (d) => live && setInfo(d),
      () => live && setInfo("error"),
    );
    return () => {
      live = false;
    };
  }, [source.mapId, source.path]);

  if (asText) return <TextViewer source={source} kind="text" />;
  if (!info) return <Loading label="Checking the file…" />;
  if (info === "error")
    return hasQuickLook ? (
      <QuickLook source={source} ctx={ctx} />
    ) : (
      <Unsupported source={source} ctx={ctx} />
    );
  const showText = (label: string) => (
    <Button onClick={() => setAsText(true)}>
      <FileTextIcon /> {label}
    </Button>
  );
  if (info.text)
    return (
      <Unsupported
        source={source}
        ctx={ctx}
        reason={`There's no preview for ${typeName(source.name)}, but this one looks like text.`}
        actions={showText("Show as text")}
      />
    );
  if (info.online && info.unknownType)
    return (
      <Unsupported
        source={source}
        ctx={ctx}
        reason={`This file type isn't supported.`}
        detail="It's online only, so it wasn't checked for text. Trying downloads it."
        actions={showText("Try showing it as text")}
      />
    );
  if (info.unknownType)
    return (
      <Unsupported
        source={source}
        ctx={ctx}
        reason="This file type isn't supported."
        detail={
          info.quickLook
            ? `It isn't text, and macOS doesn't recognise ${typeName(source.name)}.`
            : "It isn't text."
        }
      />
    );
  if (!info.quickLook) return <Unsupported source={source} ctx={ctx} />;
  return <QuickLook source={source} ctx={ctx} />;
}

function EmailLoader({ url, name, fallback }: { url: string; name: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  if (failed) return <>{fallback}</>;
  return (
    <Suspense fallback={<Loading />}>
      <EmailViewer url={url} name={name} onFail={fail} />
    </Suspense>
  );
}

/** Renders an Excalidraw drawing to SVG on the server. Click to switch between fit and full size. */
function DrawingViewer({
  source,
  ctx,
}: {
  source: Extract<Source, { from: "file" }>;
  ctx: ViewerContext;
}) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [full, setFull] = useState(false);
  const [asText, setAsText] = useState(false);
  if (asText) return <TextViewer source={source} kind="text" />;
  if (state === "error")
    return (
      <Unsupported
        source={source}
        ctx={ctx}
        reason="This drawing couldn't be rendered."
        actions={
          <Button onClick={() => setAsText(true)}>
            <FileTextIcon /> Show as text
          </Button>
        }
      />
    );
  return (
    <div className="relative size-full">
      {state === "loading" && (
        <div className="absolute inset-0">
          <Loading label="Rendering the drawing…" />
        </div>
      )}
      <div
        className={`size-full overflow-auto bg-white p-4 ${full ? "" : "flex items-center justify-center"}`}
      >
        <img
          src={urls.excalidraw(source.mapId, source.path)}
          alt={`Drawing ${source.name}`}
          title={full ? "Click to fit the window" : "Click to show at full size"}
          className={
            full
              ? "max-w-none cursor-zoom-out"
              : "max-h-full max-w-full cursor-zoom-in object-contain"
          }
          onClick={() => setFull((f) => !f)}
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
        />
      </div>
    </div>
  );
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
  const [slow, setSlow] = useState(false);
  const url = urls.thumb(source.mapId, source.path);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(t);
  }, [url]);
  if (state === "error")
    return (
      <Unsupported
        source={source}
        ctx={ctx}
        reason={`Quick Look couldn't preview ${typeName(source.name)}.`}
      />
    );
  return (
    <div className="relative flex size-full flex-col items-center justify-center gap-2 overflow-auto p-4">
      {state === "loading" && (
        <div className="absolute inset-0">
          {slow ? (
            <Centre>
              <LoaderIcon className="text-muted-foreground size-5 animate-spin" />
              <p role="status">This is taking a while. Quick Look may not support this file.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {ctx.showInFinder && (
                  <Button variant="outline" onClick={ctx.showInFinder}>
                    <FolderSearchIcon /> Show in {fileManager}
                  </Button>
                )}
                {ctx.openInApp && (
                  <Button variant="outline" onClick={ctx.openInApp}>
                    <ExternalLinkIcon /> Open in app
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setState("error")}>
                  Stop waiting
                </Button>
              </div>
            </Centre>
          ) : (
            <Loading label="Rendering a Quick Look preview…" />
          )}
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

/**
 * Keeps only fonts the browser can load. The Office viewer refuses to open a document
 * when one of its fonts fails, so a single bad font would hide the whole preview.
 */
async function usableFonts(fonts: OfficeFont[]) {
  const ok = await Promise.all(
    fonts.map((f) =>
      new FontFace("oakmap-font-check", `url("${f.src}")`).load().then(
        () => true,
        () => false,
      ),
    ),
  );
  return fonts.filter((_, n) => ok[n]);
}

function OfficeLoader({
  url,
  fontsUrl,
  kind,
  name,
  fallback,
}: {
  url: string;
  fontsUrl: string;
  kind: "docx" | "xlsx" | "pptx";
  name: string;
  fallback: ReactNode;
}) {
  const [data, setData] = useState<{ bytes: ArrayBuffer; fonts: OfficeFont[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    const bytes = fetch(url, { signal: ac.signal }).then((r) =>
      r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))),
    );
    // Installed fonts. Without them the viewer falls back to substitutes.
    const fonts = fetch(fontsUrl, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : { fonts: [] }))
      // Absolute URLs, because the viewer's workers can't resolve paths against this page.
      .then((d: { fonts: OfficeFont[] }) =>
        d.fonts.map((f) => ({ ...f, src: new URL(f.src, location.href).href })),
      )
      .then(usableFonts)
      .catch(() => []);
    Promise.all([bytes, fonts])
      .then(([b, f]) => setData({ bytes: b, fonts: f }))
      .catch((e) => !ac.signal.aborted && (console.error(e), setFailed(true)));
    return () => ac.abort();
  }, [url, fontsUrl]);
  if (failed) return <>{fallback}</>;
  if (!data) return <Loading />;
  return (
    <div className="office-preview size-full overflow-hidden bg-white text-black" data-office>
      <Suspense fallback={<Loading label="Starting the Office viewer…" />}>
        <OfficeViewer kind={kind} bytes={data.bytes} fonts={data.fonts} name={name} />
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

/** Resolves a link or image path in a Markdown file against the file's own folder. */
function resolver(source: Source) {
  const base = source.from === "file" ? source.path : source.entry;
  return (href: string) => {
    let target: string;
    try {
      target = decodeURIComponent(href.split(/[?#]/)[0]);
    } catch {
      return undefined;
    }
    if (!target) return undefined;
    const parts = target.startsWith("/") ? [] : base.split("/").slice(0, -1);
    for (const seg of target.split("/")) {
      if (seg === "..") {
        if (!parts.length) return undefined;
        parts.pop();
      } else if (seg && seg !== ".") parts.push(seg);
    }
    const p = parts.join("/");
    return source.from === "file"
      ? urls.file(source.mapId, p)
      : urls.zipEntry(source.mapId, source.path, p);
  };
}

function TextViewer({ source, kind }: { source: Source; kind: "csv" | "text" | "markdown" }) {
  const csv = kind === "csv";
  const { markdownMode } = useSettings();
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
  const plain = (
    <pre className="p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">{data.text}</pre>
  );
  const source_ = (
    <Suspense fallback={plain}>
      <LazyCode code={data.text} lang={langForExt(extOf(source.name))} className="raw-code" />
    </Suspense>
  );
  if (kind === "markdown")
    return (
      <div className="flex size-full flex-col">
        <div className="flex items-center justify-end gap-2 border-b px-3 py-1.5">
          <MarkdownModeToggle />
        </div>
        <div key={markdownMode} className="min-h-0 flex-1 overflow-auto" data-scroll>
          {markdownMode === "raw" ? (
            source_
          ) : (
            <Suspense fallback={<Loading label="Formatting…" />}>
              <MarkdownView text={data.text} resolve={resolver(source)} />
            </Suspense>
          )}
        </div>
        {note}
      </div>
    );
  return (
    <div className="flex size-full flex-col">
      <div className="min-h-0 flex-1 overflow-auto">{source_}</div>
      {note}
    </div>
  );
}

// The tooltip's data-state hides the item's own, so style the selected item by aria-checked.
const toggleItem =
  "text-muted-foreground aria-checked:bg-muted aria-checked:text-foreground gap-1.5 px-2.5 text-xs";

/** Switches Markdown between formatted and source views. The choice is remembered. */
function MarkdownModeToggle() {
  const { markdownMode } = useSettings();
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={markdownMode}
      onValueChange={(v) => v && setSettings({ markdownMode: v as "rendered" | "raw" })}
      aria-label="Markdown view"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <ToggleGroupItem value="rendered" className={toggleItem}>
            <BookOpenIcon /> Formatted
          </ToggleGroupItem>
        </TooltipTrigger>
        <TooltipContent>
          Switch view <Keys keys="r" />
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <ToggleGroupItem value="raw" className={toggleItem}>
            <CodeIcon /> Source
          </ToggleGroupItem>
        </TooltipTrigger>
        <TooltipContent>
          Switch view <Keys keys="r" />
        </TooltipContent>
      </Tooltip>
    </ToggleGroup>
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
