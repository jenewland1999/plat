// Usage: pnpm map [map-id | folder path] [--build]
// Opens the folder map for a saved map or any folder. A new folder gets a plain map config.
import { spawn } from "node:child_process";
import path from "node:path";
import { listMaps, resolveMapArg } from "../server/config.ts";

const args = process.argv.slice(2);
const prod = args.includes("--build");
const target = args.find((a) => !a.startsWith("--"));

const map = await resolveMapArg(target);
if (!map) {
  console.error("No maps yet. Run: pnpm map <folder path>");
  process.exit(1);
}
console.log(`Opening "${map.title}" (${map.root})`);
const others = (await listMaps()).filter((m) => m.id !== map.id).map((m) => m.id);
if (others.length) console.log(`Other maps: ${others.join(", ")}`);

const vp = path.join(import.meta.dirname, "..", "node_modules", ".bin", "vp");
const env = { ...process.env, FOLDER_MAP_ID: map.id };
const run = (cmd: string[]) =>
  new Promise<number>((resolve) =>
    spawn(vp, cmd, { stdio: "inherit", env }).on("close", (c) => resolve(c ?? 0)),
  );
if (prod) {
  const code = await run(["build"]);
  if (code) process.exit(code);
  await run(["preview", "--open"]);
} else {
  await run(["dev", "--open"]);
}
