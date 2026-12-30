import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { handle } from "./api.ts";
import { embedded } from "./embedded.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

/** The built app, when running from source. Run `pnpm build` first. */
const DIST = path.join(import.meta.dirname, "..", "dist");

/** Finds a file of the built app. Files inside the executable are stored gzipped. */
async function findStatic(rel: string): Promise<{ file: string; gzip: boolean } | undefined> {
  const fromBinary = embedded(`dist/${rel}.gz`);
  if (fromBinary) return { file: fromBinary, gzip: true };
  const file = path.join(DIST, rel);
  if (!file.startsWith(DIST + path.sep)) return undefined;
  const st = await stat(file).catch(() => undefined);
  return st?.isFile() ? { file, gzip: false } : undefined;
}

/** Serves the built app. Unknown paths get index.html, so links into the app work. */
async function serveStatic(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    return res.end();
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  let found = rel ? await findStatic(rel) : undefined;
  if (!found) {
    rel = "index.html";
    found = await findStatic(rel);
  }
  if (!found) {
    res.statusCode = 500;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    return res.end("The app isn't built. Run `pnpm build` first.");
  }
  res.statusCode = 200;
  res.setHeader(
    "content-type",
    TYPES[path.extname(rel).toLowerCase()] ?? "application/octet-stream",
  );
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader(
    "cache-control",
    rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  );
  if (found.gzip) res.setHeader("content-encoding", "gzip");
  if (req.method === "HEAD") return res.end();
  // Read whole files: streams can't read files inside the executable.
  try {
    res.end(await readFile(found.file));
  } catch {
    res.statusCode = 500;
    res.removeHeader("content-encoding");
    res.end();
  }
}

/** Starts the server on 127.0.0.1. Tries the next port when one is in use. */
export function startServer(port: number, tries = 20): Promise<{ url: string; close(): void }> {
  const server = createServer((req, res) => {
    void handle(req, res, () => void serveStatic(req, res));
  });
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const listen = (p: number) => server.listen(p, "127.0.0.1");
    server.on("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "EADDRINUSE" && port !== 0 && ++attempt < tries) listen(port + attempt);
      else reject(e);
    });
    server.on("listening", () => {
      const { port: actual } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${actual}`, close: () => server.close() });
    });
    listen(port);
  });
}
