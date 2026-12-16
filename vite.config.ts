import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function minifyDistJson(): Plugin {
  let outDir = "dist";
  return {
    name: "minify-dist-json",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const dataDir = resolve(outDir, "data");
      let entries: string[];
      try {
        entries = readdirSync(dataDir);
      } catch {
        return;
      }
      for (const file of entries) {
        if (!file.endsWith(".json")) continue;
        const fullPath = resolve(dataDir, file);
        const parsed: unknown = JSON.parse(readFileSync(fullPath, "utf8"));
        writeFileSync(fullPath, JSON.stringify(parsed), "utf8");
      }
    },
  };
}

export default defineConfig({
  // GitHub Pages project site: https://echokong24.github.io/hadestft/
  base: "/hadestft/",
  plugins: [react(), minifyDistJson()],
  server: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
  },
});
