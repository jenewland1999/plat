import { useEffect, useMemo, useState } from "react";
import PostalMime, { type Address, type Attachment, type Email } from "postal-mime";
import { DownloadIcon, ImageOffIcon, PaperclipIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FileIcon } from "@/components/file-icon";
import { formatSize } from "@/lib/format";

export interface EmailViewerProps {
  url: string;
  name: string;
  onFail: () => void;
}

const who = (a?: Address): string =>
  !a
    ? ""
    : a.group
      ? `${a.name}: ${a.group.map(who).join(", ")}`
      : a.name
        ? `${a.name} <${a.address}>`
        : a.address;
const list = (l?: Address[]) => (l ?? []).map(who).join(", ");

const bytesOf = (a: Attachment) => Math.floor(((a.content as string).length * 3) / 4);
const dataUrl = (a: Attachment) => `data:${a.mimeType};base64,${a.content as string}`;

function download(a: Attachment) {
  const bin = atob(a.content as string);
  const buf = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) buf[n] = bin.charCodeAt(n);
  const href = URL.createObjectURL(new Blob([buf], { type: a.mimeType }));
  const link = Object.assign(document.createElement("a"), {
    href,
    download: a.filename ?? "attachment",
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * The message body as a page for a sandboxed frame. Scripts never run. Remote images stay
 * blocked until asked for, because loading them tells the sender the message was opened.
 */
function bodyPage(email: Email, remote: boolean) {
  const cids = new Map<string, string>();
  for (const a of email.attachments)
    if (a.contentId) cids.set(a.contentId.replace(/^<|>$/g, ""), dataUrl(a));
  const html =
    email.html?.replace(/cid:([^"'\s)>]+)/gi, (m, id: string) => cids.get(id) ?? m) ??
    `<pre style="white-space:pre-wrap;font:14px/1.5 system-ui,sans-serif;margin:0">${escapeHtml(email.text ?? "")}</pre>`;
  const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${remote ? " https: http:" : ""}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>body{margin:16px;font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
}

/** Reads a saved email (.eml) and shows its headers, body and attachments. */
export default function EmailViewer({ url, name, onFail }: EmailViewerProps) {
  const [email, setEmail] = useState<Email | null>(null);
  const [remote, setRemote] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    fetch(url, { signal: ac.signal })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => PostalMime.parse(buf, { attachmentEncoding: "base64" }))
      .then(setEmail)
      .catch((e) => !ac.signal.aborted && (console.error(e), onFail()));
    return () => ac.abort();
  }, [url, onFail]);

  const page = useMemo(() => (email ? bodyPage(email, remote) : ""), [email, remote]);
  const hasRemote = useMemo(
    () => !!email?.html && /<img[^>]+src=["']?https?:/i.test(email.html),
    [email],
  );

  if (!email)
    return (
      <div className="text-muted-foreground flex size-full items-center justify-center text-sm">
        Reading {name}…
      </div>
    );

  const used = new Set(
    email.html ? [...email.html.matchAll(/cid:([^"'\s)>]+)/gi)].map((m) => m[1]) : [],
  );
  const files = email.attachments.filter(
    (a) => !(a.contentId && used.has(a.contentId.replace(/^<|>$/g, ""))),
  );
  const date = email.date ? new Date(email.date) : undefined;
  const rows: [string, string][] = [
    ["From", who(email.from)],
    ["To", list(email.to)],
    ["Cc", list(email.cc)],
    [
      "Date",
      date && !Number.isNaN(+date)
        ? date.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" })
        : (email.date ?? ""),
    ],
  ];

  return (
    <div className="flex size-full flex-col">
      <header className="bg-background flex flex-col gap-2 border-b px-4 py-3">
        <h3 className="text-base font-semibold">{email.subject || "(No subject)"}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="min-w-0 break-words">{v}</dd>
              </div>
            ))}
        </dl>
        {files.length > 0 && (
          <ul aria-label="Attachments" className="flex flex-wrap gap-1.5 pt-1">
            {files.map((a, n) => (
              <li key={n}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => download(a)}
                  aria-label={`Download ${a.filename ?? "attachment"}`}
                  className="h-auto max-w-72 py-1"
                >
                  {a.filename ? <FileIcon name={a.filename} /> : <PaperclipIcon />}
                  <span className="truncate">{a.filename ?? "Attachment"}</span>
                  <span className="text-muted-foreground text-xs">
                    {formatSize(bytesOf(a), "short")}
                  </span>
                  <DownloadIcon className="text-muted-foreground" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {hasRemote && !remote && (
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <ImageOffIcon className="size-3.5" />
            Pictures from the web are blocked, so the sender can't tell you opened this.
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => setRemote(true)}
            >
              Show pictures
            </Button>
          </div>
        )}
      </header>
      <iframe
        title={`Message body of ${name}`}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={page}
        className="min-h-0 flex-1 border-0 bg-white"
      />
    </div>
  );
}
