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
        const parsed = JSON.parse(readFileSync(fullPath, "utf8")) as Record<string, unknown>;
        if (file === "artifact-stats.json" && parsed && typeof parsed === "object") {
          const artifactsRaw = (parsed.artifacts ?? {}) as Record<string, Record<string, unknown>>;
          const slimArtifacts: Record<string, unknown> = {};
          for (const [aid, aVal] of Object.entries(artifactsRaw)) {
            const holdersRaw = (aVal.holders ?? {}) as Record<string, Record<string, unknown>>;
            const slimHolders: Record<string, unknown> = {};
            for (const [cid, hVal] of Object.entries(holdersRaw)) {
              slimHolders[cid] = {
                games: hVal.games,
                avgPlacement: hVal.avgPlacement,
                delta: hVal.delta,
                topPairItems: hVal.topPairItems,
              };
            }
            slimArtifacts[aid] = {
              games: aVal.games,
              avgPlacement: aVal.avgPlacement,
              delta: aVal.delta,
              holders: slimHolders,
            };
          }
          writeFileSync(
            fullPath,
            JSON.stringify({
              patch: parsed.patch,
              generatedAt: parsed.generatedAt,
              totalBoards: parsed.totalBoards,
              artifacts: slimArtifacts,
            }),
            "utf8",
          );
          continue;
        }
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
