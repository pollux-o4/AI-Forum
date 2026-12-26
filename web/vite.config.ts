import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { SCREENS } from "./src/screens";

const outDir = path.resolve(__dirname, "../internal/webui/dist");

// 같은 화면을 절반의 용량으로 보낸다(ADR-0019). 개발 서버와 스토리는 React로 돌고,
// 배포물은 브라우저 시험이 Preact 그대로 확인한다.
const light = [
  { find: "react/jsx-runtime", replacement: "preact/jsx-runtime" },
  { find: "react-dom/client", replacement: "preact/compat/client" },
  { find: "react-dom", replacement: "preact/compat" },
  { find: "react", replacement: "preact/compat" },
];

/** 화면을 둘로 나누면 파일을 차례로 받느라 왕복이 한 번 늘어난다. 열 화면의 파일을 처음부터 함께 받는다. */
function preloadScreen(): Plugin {
  return {
    name: "preload-screen",
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        const chunks = Object.values(bundle ?? {}).filter((file) => file.type === "chunk");
        const filesOf = (screen: string) => {
          const chunk = chunks.find((file) => file.name === screen);
          return chunk ? [chunk.fileName, ...chunk.imports.filter((name) => !isEntry(name))] : [];
        };
        const isEntry = (name: string) => chunks.some((c) => c.isEntry && c.fileName === name);
        const screens = JSON.stringify(
          SCREENS.map(({ path, name, boot }) => [path, filesOf(name), boot]),
        );
        // JS를 받는 동안 첫 화면의 값을 함께 요청한다. 실패하면 null로 내려 앱이 직접 다시 부른다.
        const script = `const p=location.pathname,[at,files,ask]=${screens}.find(([s])=>s==="/"||p===s||p.startsWith(s+"/"));for(const f of files){const l=document.createElement("link");l.rel="modulepreload";l.href="/"+f;document.head.append(l)}const id=at==="/session"&&p.split("/")[2];window.__boot=fetch(ask+(id?"?session="+id:"")).then(r=>r.ok?r.json():null).catch(()=>null)`;
        return [{ tag: "script", children: `{${script}}`, injectTo: "head-prepend" }];
      },
    },
  };
}

export default defineConfig(({ command }) => ({
  resolve: { alias: command === "build" ? light : [] },
  plugins: [
    react(),
    tailwindcss(),
    preloadScreen(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "AI-Forum",
        short_name: "AI-Forum",
        theme_color: "#0b0b0e",
        background_color: "#0b0b0e",
        display: "standalone",
        lang: "ko",
        description: "관점이 다른 AI가 토론하고 추천안을 정리해요.",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api/, /^\/ws/, /^\/mcp/, /^\/seat/],
        globPatterns: ["**/*.{js,css,html,svg,webp}"],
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
      "/seat": "http://localhost:8080",
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    // 화면이 이미 요구하는 브라우저(:has, scrollbar-gutter)에는 옛 문법 변환과 보조 코드가 필요 없다.
    target: "es2022",
    modulePreload: { polyfill: false },
    // 작은 조각은 요청과 압축에서 손해다. 재 보니 1400에서 모든 화면과 합계가 상한 안이고, 더 키우면 안 쓰는 코드까지 받는다.
    rollupOptions: { output: { experimentalMinChunkSize: 1400 } },
  },
}));
