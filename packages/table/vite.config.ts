import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";

export default defineConfig({
  plugins: [solid()],
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: () => "index.js",
    },
    rollupOptions: {
      external: [
        "solid-js",
        "@solidjs/web",
        "@tanstack/table-core",
        "@tanstack/table-core/reactivity",
        "@tanstack/store",
      ],
    },
    outDir: "dist",
    emptyOutDir: true,
  },
});