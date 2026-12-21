import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const outDir = path.resolve(__dirname, "../internal/webui/dist");

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "AI-Forum",
        short_name: "AI-Forum",
        theme_color: "#0f172a",
        background_color: "#020617",
        display: "standalone",
        icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api/, /^\/ws/, /^\/mcp/],
        globPatterns: ["**/*.{js,css,html,svg,png,ico}"],
      },
    }),
    {
      name: "keep-embed-gitkeep",
      closeBundle() {
        fs.mkdirSync(outDir, { recursive: true });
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
    rollupOptions: {
      output: {
        manualChunks: {
          pixi: ["pixi.js"],
          motion: ["motion"],
          react: ["react", "react-dom", "@base-ui/react"],
        },
      },
    },
  },
});
