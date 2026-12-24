import type { Readable } from "node:stream";
import yauzl from "yauzl";

export interface ZipEntry {
  name: string;
  size: number;
  compressed: number;
  modified: number;
  dir: boolean;
  encrypted: boolean;
}

const MAX_ENTRIES = 20_000;

function open(file: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(
      file,
      { lazyEntries: true, autoClose: false, decodeStrings: true, strictFileNames: false },
      (err, zip) => (err || !zip ? reject(err ?? new Error("Cannot open zip")) : resolve(zip)),
    );
  });
}

export async function listZip(file: string): Promise<{ entries: ZipEntry[]; truncated: boolean }> {
  const zip = await open(file);
  const entries: ZipEntry[] = [];
  let truncated = false;
  await new Promise<void>((resolve, reject) => {
    zip.on("entry", (e: yauzl.Entry) => {
      if (entries.length >= MAX_ENTRIES) {
        truncated = true;
        zip.close();
        resolve();
        return;
      }
      entries.push({
        name: e.fileName,
        size: e.uncompressedSize,
        compressed: e.compressedSize,
        modified: e.getLastModDate().getTime(),
        dir: e.fileName.endsWith("/"),
        encrypted: (e.generalPurposeBitFlag & 1) === 1,
      });
      zip.readEntry();
    });
    zip.on("end", () => resolve());
    zip.on("error", reject);
    zip.readEntry();
  });
  zip.close();
  return { entries, truncated };
}

export async function openZipEntry(
  file: string,
  name: string,
): Promise<{ stream: Readable; size: number; close: () => void }> {
  const zip = await open(file);
  return new Promise((resolve, reject) => {
    zip.on("entry", (e: yauzl.Entry) => {
      if (e.fileName !== name) {
        zip.readEntry();
        return;
      }
      if ((e.generalPurposeBitFlag & 1) === 1) {
        zip.close();
        reject(new Error("This entry is password protected."));
        return;
      }
      zip.openReadStream(e, (err, stream) => {
        if (err || !stream) {
          zip.close();
          reject(err ?? new Error("Cannot read entry"));
          return;
        }
        resolve({ stream, size: e.uncompressedSize, close: () => zip.close() });
      });
    });
    zip.on("end", () => {
      zip.close();
      reject(new Error("Entry not found"));
    });
    zip.on("error", reject);
    zip.readEntry();
  });
}

/** Reads small text parts of a zip, such as the XML inside an Office file. */
export async function readZipTexts(
  file: string,
  want: (name: string) => boolean,
  maxEach = 4 * 1024 * 1024,
): Promise<Map<string, string>> {
  const zip = await open(file);
  const out = new Map<string, string>();
  await new Promise<void>((resolve, reject) => {
    zip.on("entry", (e: yauzl.Entry) => {
      if (
        !want(e.fileName) ||
        e.uncompressedSize > maxEach ||
        (e.generalPurposeBitFlag & 1) === 1
      ) {
        zip.readEntry();
        return;
      }
      zip.openReadStream(e, (err, stream) => {
        if (err || !stream) {
          zip.readEntry();
          return;
        }
        const chunks: Buffer[] = [];
        stream.on("data", (c: Buffer) => chunks.push(c));
        stream.on("end", () => {
          out.set(e.fileName, Buffer.concat(chunks).toString("utf8"));
          zip.readEntry();
        });
        stream.on("error", reject);
      });
    });
    zip.on("end", () => resolve());
    zip.on("error", reject);
    zip.readEntry();
  });
  zip.close();
  return out;
}
