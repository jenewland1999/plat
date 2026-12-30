import { createReadStream } from "node:fs";
import { readdir, readFile, realpath, rm, stat, writeFile, mkdir } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  FLAGS_DIR,
  ICONS_DIR,
  NEW_DIR,
  cleanIcon,
  cleanLayout,
  DEFAULT_IGNORE,
  ensureMapForPath,
  expandHome,
  getMap,
  listMaps,
  removeMap,
  updateMap,
  writeJsonAtomic,
  type MapConfig,
} from "./config.ts";
import { probe, quickLook, remuxToCache, sniff, transcodeStream } from "./media.ts";
import { cachedScan, forgetScan, scan, scanStatus, startScan } from "./scan.ts";
import { listZip, openZipEntry, readZipTexts } from "./zip.ts";
import { familiesInXml, fontBytes, fontsFor } from "./fonts.ts";
import { renderToSvg } from "./vendor/excalidraw-export/src/renderer.js";

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  txt: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8",
};

const TEXT_LIMIT = 1024 * 1024;
const EXCALIDRAW_LIMIT = 100 * 1024 * 1024;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

async function bytes(req: IncomingMessage, limit = 20 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, "Request too large");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

async function body(req: IncomingMessage): Promise<unknown> {
  if (!String(req.headers["content-type"]).startsWith("application/json"))
    throw new HttpError(415, "JSON required");
  const b = await bytes(req);
  return b.length ? JSON.parse(b.toString("utf8")) : {};
}

const ICON_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Asks macOS for a folder with the standard Choose Folder window. */
function pickFolder(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const p = spawn("osascript", [
      "-e",
      'POSIX path of (choose folder with prompt "Choose a folder to map")',
    ]);
    let out = "";
    let err = "";
    p.stdout.on("data", (d: Buffer) => (out += d.toString()));
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("close", (code) => {
      if (code === 0) resolve(out.trim().replace(/\/$/, "") || null);
      else if (/-128/.test(err)) resolve(null);
      else reject(new HttpError(500, "Couldn't open the folder picker."));
    });
  });
}

/** Secrets stay unread: .env files are listed by the scan but never served. */
export function isSecretName(name: string) {
  const base = path.basename(name).toLowerCase();
  return base === ".env" || base.startsWith(".env.") || base.endsWith(".env");
}

/** Resolves a map-relative path and refuses anything outside the map root. */
async function inside(config: MapConfig, rel: string | null, allowSecret = false): Promise<string> {
  if (rel === null) throw new HttpError(400, "Missing path");
  if (!allowSecret && isSecretName(rel))
    throw new HttpError(403, "Previews of .env files are turned off.");
  const root = await realpath(config.root);
  const target = path.resolve(root, rel);
  if (target !== root && !target.startsWith(root + path.sep))
    throw new HttpError(403, "Path is outside the map");
  let real;
  try {
    real = await realpath(target);
  } catch {
    throw new HttpError(404, "Not found");
  }
  if (real !== root && !real.startsWith(root + path.sep))
    throw new HttpError(403, "Path is outside the map");
  return real;
}

function typeOf(name: string) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return TYPES[ext] ?? "application/octet-stream";
}

/** Serves a file with HTTP range support, so video and audio can seek. */
async function serveFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  type = typeOf(file),
) {
  const st = await stat(file);
  if (!st.isFile()) throw new HttpError(400, "Not a file");
  res.setHeader("accept-ranges", "bytes");
  res.setHeader("content-type", type);
  res.setHeader("cache-control", "private, max-age=60");
  res.setHeader("x-content-type-options", "nosniff");
  if (type === "image/svg+xml")
    res.setHeader(
      "content-security-policy",
      "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    );
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range && st.size > 0) {
    let start = range[1] ? Number(range[1]) : 0;
    let end = range[2] ? Number(range[2]) : st.size - 1;
    if (!range[1] && range[2]) {
      start = Math.max(0, st.size - Number(range[2]));
      end = st.size - 1;
    }
    if (start >= st.size || end < start) {
      res.statusCode = 416;
      res.setHeader("content-range", `bytes */${st.size}`);
      res.end();
      return;
    }
    end = Math.min(end, st.size - 1);
    res.statusCode = 206;
    res.setHeader("content-range", `bytes ${start}-${end}/${st.size}`);
    res.setHeader("content-length", String(end - start + 1));
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.statusCode = 200;
  res.setHeader("content-length", String(st.size));
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(file).pipe(res);
}

function sameOrigin(req: IncomingMessage) {
  const host = req.headers.host ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  const site = req.headers["sec-fetch-site"];
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) return false;
  return true;
}

const req2 = createRequire(import.meta.url);
let latinAssets: string | undefined;
function fontsLatinDir() {
  if (!latinAssets) {
    const fontsPkg = req2.resolve("@betteroffice/fonts/package.json");
    const latinPkg = createRequire(fontsPkg).resolve("@betteroffice/fonts-latin/package.json");
    latinAssets = path.join(path.dirname(latinPkg), "assets");
  }
  return latinAssets;
}

async function handleFonts(res: ServerResponse, url: URL) {
  // /fonts/latin/<version>/<file>
  const m = url.pathname.match(/^\/fonts\/latin\/[^/]+\/([A-Za-z0-9._-]+)$/);
  if (!m) throw new HttpError(404, "Not found");
  const file = path.join(fontsLatinDir(), m[1]);
  const data = await readFile(file).catch(() => {
    throw new HttpError(404, "Not found");
  });
  res.setHeader("content-type", "application/octet-stream");
  res.setHeader("cache-control", "public, max-age=31536000, immutable");
  res.end(data);
}

export async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const isApi = url.pathname.startsWith("/api/");
  const isFonts = url.pathname.startsWith("/fonts/");
  if (!isApi && !isFonts) return next();
  try {
    if (!sameOrigin(req)) throw new HttpError(403, "Forbidden");
    if (isFonts) return await handleFonts(res, url);
    const parts = url.pathname.split("/").filter(Boolean).slice(1); // drop "api"
    const q = url.searchParams;

    if (parts[0] === "fonts" && parts[1]) {
      const data = await fontBytes(parts[1]);
      if (!data) throw new HttpError(404, "Not found");
      res.setHeader("content-type", "font/ttf");
      res.setHeader("cache-control", "private, max-age=86400");
      res.end(data);
      return;
    }

    if (parts[0] === "pick-folder" && req.method === "POST") {
      return send(res, 200, { path: await pickFolder() });
    }

    // Checks a folder before it becomes a map, and lists its top-level folders for setup.
    if (parts[0] === "inspect-folder" && req.method === "POST") {
      const b = (await body(req)) as { path?: unknown };
      if (typeof b.path !== "string" || !b.path.trim()) throw new HttpError(400, "Missing path");
      const root = path.resolve(expandHome(b.path.trim()));
      const st = await stat(root).catch(() => undefined);
      if (!st?.isDirectory()) throw new HttpError(400, "That folder doesn't exist.");
      const existing = (await listMaps()).find((m) => path.resolve(m.root) === root);
      const ignore = new Set(DEFAULT_IGNORE);
      const entries = await readdir(root, { withFileTypes: true }).catch(() => {
        throw new HttpError(400, "That folder can't be read.");
      });
      const folders = entries
        .filter((d) => d.isDirectory() && !ignore.has(d.name))
        .map((d) => d.name)
        .sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" }));
      return send(res, 200, {
        root,
        title: path.basename(root) || root,
        existing: existing?.id ?? null,
        folders,
      });
    }

    if (parts[0] === "maps" && parts.length === 1) {
      if (req.method === "GET") {
        const maps = await listMaps();
        const info = await Promise.all(
          maps.map(async (m) => {
            const status = scanStatus(m.id);
            const cached = await cachedScan(m);
            return {
              id: m.id,
              title: m.title,
              root: m.root,
              icon: m.icon,
              scanning: !!status?.running,
              scannedAt: cached?.scannedAt ?? null,
            };
          }),
        );
        return send(res, 200, {
          maps: info,
          current: process.env.FOLDER_MAP_ID ?? maps[0]?.id ?? null,
        });
      }
      if (req.method === "POST") {
        const b = (await body(req)) as { path?: string; title?: unknown; layout?: unknown };
        if (!b.path) throw new HttpError(400, "Missing path");
        const layout = b.layout === undefined ? undefined : cleanLayout(b.layout);
        if (b.layout !== undefined && !layout)
          throw new HttpError(400, "Those map settings aren't valid.");
        const title = typeof b.title === "string" ? b.title.trim().slice(0, 80) : undefined;
        const st = await stat(b.path.replace(/^~\//, `${process.env.HOME}/`)).catch(
          () => undefined,
        );
        if (!st?.isDirectory()) throw new HttpError(400, "That folder doesn't exist.");
        const root = path.resolve(expandHome(b.path));
        const existed = (await listMaps()).some((m) => path.resolve(m.root) === root);
        const m = await ensureMapForPath(b.path);
        // Setup choices only apply to a new map, never to one that's already set up.
        if (!existed && (layout || title))
          await updateMap(m.id, { title: title || undefined, layout });
        return send(res, 200, { id: m.id });
      }
    }

    if (parts[0] !== "maps" || !parts[1]) throw new HttpError(404, "Not found");
    const config = await getMap(decodeURIComponent(parts[1]));
    if (!config) throw new HttpError(404, "Map not found");
    const action = parts[2] ?? "";

    switch (action) {
      case "":
        if (req.method === "PATCH") {
          const b = (await body(req)) as {
            title?: unknown;
            icon?: unknown;
            description?: unknown;
            layout?: unknown;
          };
          const layout = b.layout === undefined ? undefined : cleanLayout(b.layout);
          if (b.layout !== undefined && !layout)
            throw new HttpError(400, "Those map settings aren't valid.");
          const d = b.description as { path?: unknown; text?: unknown } | undefined;
          let description: { path: string; text: string } | undefined;
          if (d !== undefined) {
            if (
              typeof d?.path !== "string" ||
              typeof d.text !== "string" ||
              !d.path ||
              d.path.startsWith("/") ||
              d.path.split("/").some((s) => s === "" || s === "." || s === "..")
            )
              throw new HttpError(400, "That description isn't valid.");
            description = { path: d.path, text: d.text.trim().slice(0, 2000) };
          }
          const title = typeof b.title === "string" ? b.title.trim().slice(0, 80) : undefined;
          if (title === "") throw new HttpError(400, "The name can't be empty.");
          const icon =
            b.icon === null ? null : b.icon === undefined ? undefined : cleanIcon(b.icon);
          if (b.icon !== undefined && b.icon !== null && !icon)
            throw new HttpError(400, "That icon isn't supported.");
          if (icon !== undefined && config.icon?.kind === "image")
            await rm(path.join(ICONS_DIR, config.icon.file), { force: true });
          await updateMap(config.id, { title, icon, description, layout });
          return send(res, 200, await getMap(config.id));
        }
        if (req.method === "DELETE") {
          await removeMap(config.id);
          await forgetScan(config.id);
          return send(res, 200, { ok: true });
        }
        return send(res, 200, config);
      case "icon": {
        if (req.method === "POST") {
          const ext = ICON_TYPES[String(req.headers["content-type"]).split(";")[0]];
          if (!ext) throw new HttpError(415, "Use a PNG, JPEG, WebP or GIF image.");
          const data = await bytes(req, 2 * 1024 * 1024);
          if (!data.length) throw new HttpError(400, "The image is empty.");
          if (config.icon?.kind === "image")
            await rm(path.join(ICONS_DIR, config.icon.file), { force: true });
          const file = `${config.id}-${Date.now()}.${ext}`;
          await mkdir(ICONS_DIR, { recursive: true });
          await writeFile(path.join(ICONS_DIR, file), data);
          await updateMap(config.id, { icon: { kind: "image", file, v: Date.now() } });
          return send(res, 200, await getMap(config.id));
        }
        if (config.icon?.kind !== "image") throw new HttpError(404, "Not found");
        return await serveFile(req, res, path.join(ICONS_DIR, path.basename(config.icon.file)));
      }
      case "scan": {
        if (req.method === "POST") {
          void startScan(config);
          return send(res, 200, scanStatus(config.id));
        }
        if (q.get("cached") === "1") {
          const hit = await cachedScan(config);
          if (!hit) return send(res, 200, null);
          return send(res, 200, hit);
        }
        return send(res, 200, await scan(config, q.get("refresh") === "1"));
      }
      case "scan-status":
        return send(res, 200, scanStatus(config.id) ?? null);
      case "flags": {
        const file = path.join(FLAGS_DIR, `${config.id}.json`);
        if (req.method === "GET") {
          const data = await readFile(file, "utf8").then(JSON.parse, () => ({ flags: {} }));
          return send(res, 200, data);
        }
        if (req.method === "PUT") {
          const b = (await body(req)) as { flags?: Record<string, unknown> };
          if (!b.flags || typeof b.flags !== "object") throw new HttpError(400, "Missing flags");
          await writeJsonAtomic(file, { flags: b.flags, updatedAt: new Date().toISOString() });
          return send(res, 200, { ok: true });
        }
        break;
      }
      case "new": {
        const file = path.join(NEW_DIR, `${config.id}.json`);
        if (req.method === "GET") {
          const data = await readFile(file, "utf8").then(JSON.parse, () => ({ items: {} }));
          return send(res, 200, data);
        }
        if (req.method === "PUT") {
          const b = (await body(req)) as { items?: Record<string, unknown> };
          if (!b.items || typeof b.items !== "object") throw new HttpError(400, "Missing items");
          await writeJsonAtomic(file, { items: b.items, updatedAt: new Date().toISOString() });
          return send(res, 200, { ok: true });
        }
        break;
      }
      case "file":
        return await serveFile(req, res, await inside(config, q.get("path")));
      case "text": {
        const file = await inside(config, q.get("path"));
        const st = await stat(file);
        const fh = createReadStream(file, { start: 0, end: Math.min(st.size, TEXT_LIMIT) - 1 });
        const chunks: Buffer[] = [];
        if (st.size > 0) for await (const c of fh) chunks.push(c as Buffer);
        return send(res, 200, {
          text: Buffer.concat(chunks).toString("utf8"),
          truncated: st.size > TEXT_LIMIT,
          size: st.size,
        });
      }
      case "probe":
        return send(res, 200, await probe(await inside(config, q.get("path"))));
      case "video": {
        const file = await inside(config, q.get("path"));
        const info = await probe(file);
        if (q.get("mode") !== "transcode") {
          const cached = await remuxToCache(file, info).catch(() => undefined);
          if (cached) return await serveFile(req, res, cached, "video/mp4");
        }
        const start = Math.max(0, Number(q.get("start") ?? 0) || 0);
        res.statusCode = 200;
        res.setHeader("content-type", "video/mp4");
        res.setHeader("cache-control", "no-store");
        res.setHeader("x-video-duration", String(info.duration ?? ""));
        const p = transcodeStream(file, start);
        p.stdout.pipe(res);
        res.on("close", () => p.kill("SIGKILL"));
        return;
      }
      case "office-fonts": {
        const families = new Set<string>();
        if (!q.get("entry")) {
          const parts = await readZipTexts(
            await inside(config, q.get("path")),
            (n) => /^(word|ppt|xl)\/.*\.xml$/.test(n) && !/\/(media|embeddings)\//.test(n),
          ).catch(() => new Map<string, string>());
          for (const xml of parts.values()) familiesInXml(xml, families);
        }
        return send(res, 200, { families: [...families], fonts: await fontsFor(families) });
      }
      case "zip":
        return send(res, 200, await listZip(await inside(config, q.get("path"))));
      case "zip-entry": {
        const file = await inside(config, q.get("path"));
        const name = q.get("entry");
        if (!name) throw new HttpError(400, "Missing entry");
        if (isSecretName(name)) throw new HttpError(403, "Previews of .env files are turned off.");
        const e = await openZipEntry(file, name);
        res.statusCode = 200;
        res.setHeader("content-type", typeOf(name));
        res.setHeader("content-length", String(e.size));
        res.setHeader("x-content-type-options", "nosniff");
        if (typeOf(name) === "image/svg+xml")
          res.setHeader(
            "content-security-policy",
            "sandbox; default-src 'none'; style-src 'unsafe-inline'",
          );
        e.stream.pipe(res);
        e.stream.on("end", e.close);
        res.on("close", e.close);
        return;
      }
      case "excalidraw": {
        const file = await inside(config, q.get("path"));
        if ((await stat(file)).size > EXCALIDRAW_LIMIT)
          throw new HttpError(413, "This drawing is too large to preview.");
        let doc: unknown;
        try {
          doc = JSON.parse(await readFile(file, "utf8"));
        } catch {
          throw new HttpError(422, "This file isn't a valid Excalidraw drawing.");
        }
        const svg = renderToSvg(doc);
        res.statusCode = 200;
        res.setHeader("content-type", "image/svg+xml");
        res.setHeader("cache-control", "no-store");
        res.setHeader("x-content-type-options", "nosniff");
        // Drawings embed their images and the Virgil font as data URLs.
        res.setHeader(
          "content-security-policy",
          "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
        );
        return res.end(svg);
      }
      case "sniff":
        return send(res, 200, await sniff(await inside(config, q.get("path"))));
      case "thumb": {
        const png = await quickLook(
          await inside(config, q.get("path")),
          Number(q.get("size") ?? 1600) || 1600,
        );
        return await serveFile(req, res, png, "image/png");
      }
      case "open": {
        if (req.method !== "POST") break;
        const b = (await body(req)) as { path?: string; reveal?: boolean };
        const target = await inside(config, b.path ?? null, true);
        spawn("open", b.reveal ? ["-R", target] : [target], {
          stdio: "ignore",
          detached: true,
        }).unref();
        return send(res, 200, { ok: true });
      }
    }
    throw new HttpError(404, "Not found");
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!res.headersSent) send(res, status, { error: e instanceof Error ? e.message : String(e) });
    else res.end();
  }
}
