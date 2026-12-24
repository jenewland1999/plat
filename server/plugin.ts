import type { Plugin } from "vite-plus";
import { handle } from "./api.ts";

/** Serves the folder-map API from the Vite dev and preview servers. */
export function folderMapApi(): Plugin {
  return {
    name: "folder-map-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
  };
}
