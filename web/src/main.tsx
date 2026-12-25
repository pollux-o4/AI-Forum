import { type ComponentType, lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { type ScreenName, screenAt } from "./screens";
import { installPreloadGuard } from "./sync/preloadGuard";

installPreloadGuard();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element");
}

// 화면들은 서로의 코드를 받지 않는다. 오가는 길은 평범한 링크다.
const LOADERS: Record<ScreenName, () => Promise<{ default: ComponentType }>> = {
  App: () => import("./App").then((m) => ({ default: m.App })),
  RoomApp: () => import("./RoomApp").then((m) => ({ default: m.RoomApp })),
  LoginApp: () => import("./LoginApp").then((m) => ({ default: m.LoginApp })),
  LobbyApp: () => import("./LobbyApp").then((m) => ({ default: m.LobbyApp })),
};
const Screen = lazy(LOADERS[screenAt(window.location.pathname).name]);

createRoot(rootEl).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  </StrictMode>,
);
