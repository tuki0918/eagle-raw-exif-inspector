/// <reference types="vitest/config" />
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  base: "./", // for Eagle Plugin
  build: {
    rollupOptions: {
      // index.html: inspector panel; batch.html: window plugin (manifest "main")
      input: {
        inspector: path.resolve(__dirname, "index.html"),
        batch: path.resolve(__dirname, "batch.html"),
      },
    },
  },
  plugins: [react(), tailwindcss()],
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: "./vitest.setup.ts",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
