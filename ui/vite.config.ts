import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Builds the whole UI into one self-contained dist/index.html (JS and CSS inlined).
// scripts/embed-ui.mjs then embeds that file into the CLI, so `ekagra ui` needs no extra files.
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: {
    // `npm run dev:ui` proxies the API to a running `ekagra ui --no-open` on the default port.
    proxy: { "/api": { target: "http://127.0.0.1:4321", changeOrigin: false } },
  },
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: Infinity, cssCodeSplit: false },
});
