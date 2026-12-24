import { createHash } from "node:crypto";
import { open, readdir, readFile, type FileHandle } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

/**
 * Finds fonts installed on this Mac, including the fonts that Microsoft Office ships and downloads,
 * so Office previews can use the real faces (Aptos, Calibri, Segoe UI and so on) instead of substitutes.
 * Fonts are read only from these folders and served only to this app.
 */
const FONT_DIRS = [
  "/Applications/Microsoft Word.app/Contents/Resources/DFonts",
  "/Applications/Microsoft PowerPoint.app/Contents/Resources/DFonts",
  path.join(homedir(), "Library/Group Containers/UBF8T346G9.Office/FontCache/4/CloudFonts"),
  path.join(homedir(), "Library/Fonts"),
  "/Library/Fonts",
  "/System/Library/Fonts",
  "/System/Library/Fonts/Supplemental",
];

export interface FontFaceInfo {
  key: string;
  file: string;
  /** Offset of the face's table directory. Non-zero only inside a font collection (.ttc). */
  offset: number;
  family: string;
  /** Every family name the face answers to, such as "Aptos" and "Aptos Display". */
  names: string[];
  weight: number;
  italic: boolean;
}

function readName(buf: Buffer, nameOff: number): { family?: string; typo?: string } {
  const count = buf.readUInt16BE(nameOff + 2);
  const strings = nameOff + buf.readUInt16BE(nameOff + 4);
  const found: Record<number, { score: number; value: string }> = {};
  for (let i = 0; i < count; i++) {
    const r = nameOff + 6 + i * 12;
    const platform = buf.readUInt16BE(r);
    const lang = buf.readUInt16BE(r + 4);
    const id = buf.readUInt16BE(r + 6);
    if (id !== 1 && id !== 16) continue;
    const len = buf.readUInt16BE(r + 8);
    const start = strings + buf.readUInt16BE(r + 10);
    let value: string;
    let score: number;
    if (platform === 3 || platform === 0) {
      const b = Buffer.from(buf.subarray(start, start + len));
      b.swap16();
      value = b.toString("utf16le");
      score = platform === 3 && lang === 0x409 ? 3 : 2;
    } else if (platform === 1) {
      value = buf.subarray(start, start + len).toString("latin1");
      score = lang === 0 ? 1 : 0;
    } else continue;
    if (!found[id] || found[id].score < score) found[id] = { score, value };
  }
  return { family: found[1]?.value, typo: found[16]?.value };
}

async function readAt(fh: FileHandle, pos: number, len: number) {
  const b = Buffer.alloc(len);
  const { bytesRead } = await fh.read(b, 0, len, pos);
  return b.subarray(0, bytesRead);
}

/** Reads a face's family, weight and style from its name, OS/2 and head tables without loading the whole file. */
async function parseFace(
  fh: FileHandle,
  off: number,
): Promise<Omit<FontFaceInfo, "key" | "file" | "offset"> | undefined> {
  const hdr = await readAt(fh, off, 12);
  const numTables = hdr.readUInt16BE(4);
  const dir = await readAt(fh, off + 12, numTables * 16);
  const tables: Record<string, { offset: number; length: number }> = {};
  for (let i = 0; i < numTables; i++) {
    const r = i * 16;
    tables[dir.toString("latin1", r, r + 4)] = {
      offset: dir.readUInt32BE(r + 8),
      length: dir.readUInt32BE(r + 12),
    };
  }
  // Bitmap faces, such as Apple Color Emoji, can't be loaded by the browser. The Office viewer
  // then refuses to open the whole document, so leave them out.
  if (!tables.name || tables.sbix || !(tables.glyf || tables["CFF "] || tables.CFF2))
    return undefined;
  const { family, typo } = readName(
    await readAt(fh, tables.name.offset, Math.min(tables.name.length, 256 * 1024)),
    0,
  );
  const name = typo || family;
  if (!name) return undefined;
  const names = [...new Set([typo, family].filter((n): n is string => !!n))];
  let weight = 400;
  let italic = false;
  if (tables["OS/2"]) {
    const os2 = await readAt(fh, tables["OS/2"].offset, 64);
    weight = os2.readUInt16BE(4) || 400;
    italic = (os2.readUInt16BE(62) & 1) === 1;
  } else if (tables.head) {
    const mac = (await readAt(fh, tables.head.offset, 46)).readUInt16BE(44);
    weight = mac & 1 ? 700 : 400;
    italic = (mac & 2) === 2;
  }
  return { family: name, names, weight, italic };
}

async function walk(dir: string, out: string[], depth = 0) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth < 2) await walk(p, out, depth + 1);
    else if (/\.(ttf|otf|ttc)$/i.test(e.name)) out.push(p);
  }
}

let indexPromise: Promise<Map<string, FontFaceInfo[]>> | undefined;
const byKey = new Map<string, FontFaceInfo>();

/** Builds a family -> faces index once per server run. Only reads font headers. */
export function fontIndex() {
  indexPromise ??= (async () => {
    const files: string[] = [];
    for (const d of FONT_DIRS) await walk(d, files);
    const index = new Map<string, FontFaceInfo[]>();
    const seen = new Set<string>();
    for (const file of files) {
      let fh: FileHandle;
      try {
        fh = await open(file, "r");
      } catch {
        continue;
      }
      let offsets = [0];
      try {
        const top = await readAt(fh, 0, 12);
        if (top.toString("latin1", 0, 4) === "ttcf") {
          const n = top.readUInt32BE(8);
          const list = await readAt(fh, 12, n * 4);
          offsets = Array.from({ length: n }, (_, i) => list.readUInt32BE(i * 4));
        }
      } catch {
        offsets = [];
      }
      for (const offset of offsets) {
        let face;
        try {
          face = await parseFace(fh, offset);
        } catch {
          continue;
        }
        if (!face) continue;
        const key = createHash("sha1").update(`${file}#${offset}`).digest("hex").slice(0, 16);
        const info: FontFaceInfo = { key, file, offset, ...face };
        for (const n of face.names) {
          const id = `${n.toLowerCase()}|${face.weight}|${face.italic}`;
          // The first folder wins, so Office's own copies beat older system copies.
          if (seen.has(id)) continue;
          seen.add(id);
          byKey.set(key, info);
          const list = index.get(n.toLowerCase()) ?? [];
          list.push(info);
          index.set(n.toLowerCase(), list);
        }
      }
      await fh.close();
    }
    return index;
  })();
  return indexPromise;
}

/**
 * Returns a standalone font file for a face. Faces inside a collection are copied out on their own,
 * and empty tables are dropped: the Office viewer can't paint any text once it meets one (Consolas has an empty `prep`).
 */
export async function fontBytes(key: string): Promise<Buffer | undefined> {
  await fontIndex();
  const info = byKey.get(key);
  if (!info) return undefined;
  const buf = await readFile(info.file);
  const off = info.offset;
  const all = Array.from({ length: buf.readUInt16BE(off + 4) }, (_, i) => {
    const r = off + 12 + i * 16;
    return {
      rec: buf.subarray(r, r + 16),
      offset: buf.readUInt32BE(r + 8),
      length: buf.readUInt32BE(r + 12),
    };
  });
  const tables = all.filter((t) => t.length > 0);
  if (off === 0 && tables.length === all.length) return buf;
  const n = tables.length;
  const head = 12 + n * 16;
  let size = head;
  for (const t of tables) size += (t.length + 3) & ~3;
  const out = Buffer.alloc(size);
  buf.copy(out, 0, off, off + 4);
  const pow = 2 ** Math.floor(Math.log2(n));
  out.writeUInt16BE(n, 4);
  out.writeUInt16BE(pow * 16, 6);
  out.writeUInt16BE(Math.log2(pow), 8);
  out.writeUInt16BE(n * 16 - pow * 16, 10);
  let pos = head;
  tables.forEach((t, i) => {
    t.rec.copy(out, 12 + i * 16);
    out.writeUInt32BE(pos, 12 + i * 16 + 8);
    buf.copy(out, pos, t.offset, t.offset + t.length);
    pos += (t.length + 3) & ~3;
  });
  return out;
}

/** Bump when served font bytes change, so browsers don't reuse old copies. */
const FONT_REV = 2;

export interface FontDefinitionOut {
  family: string;
  src: string;
  weight: number;
  style: "normal" | "italic";
}

/** Maps the font names a document asks for to faces on this Mac. */
export async function fontsFor(families: Iterable<string>): Promise<FontDefinitionOut[]> {
  const index = await fontIndex();
  const out: FontDefinitionOut[] = [];
  const done = new Set<string>();
  for (const fam of families) {
    const k = fam.toLowerCase();
    if (done.has(k)) continue;
    done.add(k);
    const faces = index.get(k);
    // Documents ask for regular and bold only. Extra weights in the same family make the viewer fail to open.
    for (const italic of [false, true]) {
      const set = (faces ?? []).filter((f) => f.italic === italic);
      const near = (target: number, list: FontFaceInfo[]) =>
        list.reduce<FontFaceInfo | undefined>(
          (best, f) =>
            !best || Math.abs(f.weight - target) < Math.abs(best.weight - target) ? f : best,
          undefined,
        );
      const regular = near(
        400,
        set.filter((f) => f.weight < 600),
      );
      const bold = near(
        700,
        set.filter((f) => f.weight >= 600),
      );
      const style = italic ? "italic" : "normal";
      if (regular)
        out.push({
          family: fam,
          src: `/api/fonts/${regular.key}?v=${FONT_REV}`,
          weight: 400,
          style,
        });
      if (bold)
        out.push({ family: fam, src: `/api/fonts/${bold.key}?v=${FONT_REV}`, weight: 700, style });
    }
  }
  return out;
}

/** Pulls font family names out of the XML parts of a .docx, .xlsx or .pptx. */
export function familiesInXml(xml: string, into: Set<string>) {
  const add = (v: string | undefined) => v && !v.startsWith("+") && into.add(v);
  // Latin text only: theme fonts for other scripts would pull in dozens of unused families.
  for (const m of xml.matchAll(/<a:(?:latin|sym) typeface="([^"]+)"/g)) add(m[1]);
  for (const m of xml.matchAll(/<w:rFonts\b[^>]*>/g))
    for (const a of m[0].matchAll(/w:(?:ascii|hAnsi)="([^"]+)"/g)) add(a[1]);
  for (const m of xml.matchAll(/<(?:name|rFont) val="([^"]+)"/g)) add(m[1]);
}
