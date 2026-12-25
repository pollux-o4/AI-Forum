import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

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
        const files = JSON.stringify([filesOf("App"), filesOf("RoomApp")]);
        const preload = `for(const f of ${files}[+location.pathname.startsWith("/room")]){const l=document.createElement("link");l.rel="modulepreload";l.href="/"+f;document.head.append(l)}`;
        // JS를 받는 동안 첫 화면 묶음을 함께 요청한다. 실패하면 null로 내려 앱이 직접 다시 부른다.
        const boot = `const p=location.pathname;if(p==="/"||p.startsWith("/session/")){const m=p.match(/^\\/session\\/([^/]+)\\/?$/);window.__forumBoot=fetch("/api/boot"+(m?"?session="+m[1]:"")).then(r=>r.ok?r.json():null).catch(()=>null)}`;
        return [{ tag: "script", children: `${preload};${boot}`, injectTo: "head-prepend" }];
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
        icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api/, /^\/ws/, /^\/mcp/, /^\/seat/],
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
      "/seat": "http://localhost:8080",
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    // 화면이 이미 요구하는 브라우저(:has, scrollbar-gutter)에는 옛 문법 변환과 보조 코드가 필요 없다.
    target: "es2022",
    modulePreload: { polyfill: false },
  },
}));
