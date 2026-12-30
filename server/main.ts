import { listMaps, resolveMapArg } from "./config.ts";
import { openInApp } from "./platform.ts";
import { startServer } from "./serve.ts";

const HELP = `Plat: a visual map of your folders, for tidying them up.

Usage:
  plat                 Open your most recent map, or start setting one up
  plat <folder>        Map a folder and open it
  plat <map-id>        Open a saved map

Options:
  --port <number>      Port to use (default 5179, or the next free one)
  --no-open            Don't open the browser
  -v, --version        Show the version
  -h, --help           Show this help

Plat only listens on 127.0.0.1, so other computers can't reach it.
Press Ctrl+C to stop it.`;

export async function main(argv: string[], version: string) {
  const args = [...argv];
  const flag = (name: string) => {
    const i = args.indexOf(name);
    if (i < 0) return false;
    args.splice(i, 1);
    return true;
  };
  if (flag("-h") || flag("--help")) return console.log(HELP);
  if (flag("-v") || flag("--version")) return console.log(version);
  const noOpen = flag("--no-open");
  let port = 5179;
  const p = args.indexOf("--port");
  if (p >= 0) {
    port = Number(args[p + 1]);
    args.splice(p, 2);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      console.error("--port needs a number from 0 to 65535.");
      process.exit(2);
    }
  }
  const unknown = args.find((a) => a.startsWith("-"));
  if (unknown) {
    console.error(`Unknown option: ${unknown}\n\n${HELP}`);
    process.exit(2);
  }

  let map;
  try {
    map = await resolveMapArg(args[0]);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
  if (map) process.env.PLAT_MAP_ID = map.id;

  const server = await startServer(port);
  const url = map ? `${server.url}/?map=${encodeURIComponent(map.id)}` : server.url;
  console.log(`Plat ${version} is running at ${url}`);
  if (map) console.log(`Map: "${map.title}" (${map.root})`);
  else console.log("No maps yet. Choose a folder in the browser to start.");
  const others = (await listMaps()).filter((m) => m.id !== map?.id).map((m) => m.id);
  if (others.length) console.log(`Other maps: ${others.join(", ")}`);
  console.log("Press Ctrl+C to stop.");
  if (!noOpen) openInApp(url);

  const stop = () => {
    server.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (import.meta.main) {
  const { readFile } = await import("node:fs/promises");
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  };
  await main(process.argv.slice(2), pkg.version);
}
