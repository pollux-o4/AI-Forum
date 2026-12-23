import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { installPreloadGuard } from "./sync/preloadGuard";

installPreloadGuard();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element");
}

// 포럼과 방은 서로의 코드를 받지 않는다. 두 곳을 오가는 길은 평범한 링크다.
const Screen = window.location.pathname.startsWith("/room")
  ? lazy(() => import("./RoomApp").then((m) => ({ default: m.RoomApp })))
  : lazy(() => import("./App").then((m) => ({ default: m.App })));

createRoot(rootEl).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  </StrictMode>,
);
