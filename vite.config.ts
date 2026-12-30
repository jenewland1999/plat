import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import { folderMapApi } from "./server/plugin.ts";

// https://vite.dev/config/
export default defineConfig({
  fmt: { ignorePatterns: ["server/vendor/**", "server/generated/**", "release/**"] },
  lint: {
    ignorePatterns: ["server/vendor/**", "server/generated/**", "release/**"],
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
      "react/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
        },
      ],
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
    ],
  },
  plugins: lazyPlugins(() => [react(), tailwindcss(), folderMapApi()]),
  server: { host: "127.0.0.1", port: 5179 },
  preview: { host: "127.0.0.1", port: 5179 },
  worker: { format: "es" },
  optimizeDeps: {
    exclude: [
      "@betteroffice/docx",
      "@betteroffice/docx-react",
      "@betteroffice/xlsx",
      "@betteroffice/xlsx-react",
      "@betteroffice/pptx",
      "@betteroffice/pptx-react",
      "@betteroffice/fonts",
    ],
  },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
});
