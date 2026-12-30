import { readFileSync } from "node:fs";
import { embedded } from "./embedded.ts";
import { renderToSvg } from "./vendor/excalidraw-export/src/renderer.js";

let virgil: string | undefined;

/**
 * Renders an Excalidraw drawing to SVG. The vendored renderer embeds the Virgil font from
 * its own folder, which doesn't exist inside the single executable, so add it from there.
 */
export function excalidrawSvg(doc: unknown): string {
  const svg = renderToSvg(doc);
  const font = embedded("virgil.woff2");
  if (!font || svg.includes("@font-face")) return svg;
  virgil ??= readFileSync(font).toString("base64");
  const style = `<defs><style>@font-face { font-family: 'Virgil'; src: url('data:font/woff2;base64,${virgil}') format('woff2'); }</style></defs>`;
  return svg.replace(/<svg\b[^>]*>/, (open) => open + style);
}
