import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const outDir = path.resolve(__dirname, "../internal/webui/dist");

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "keep-embed-gitkeep",
      closeBundle() {
        fs.writeFileSync(path.join(outDir, ".gitkeep"), "");
      },
    },
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8080",
      "/ws": {
        target: "ws://localhost:8080",
        ws: true,
      },
      "/mcp": "http://localhost:8080",
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
  },
});
