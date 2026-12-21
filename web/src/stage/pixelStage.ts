import { Application, Graphics } from "pixi.js";

interface StageHandle {
  destroy: () => void;
}

/**
 * Mounts an isolated PixiJS v8 pixel-art canvas inside the given container.
 * Safe against React StrictMode double-mount and Vite HMR reloads.
 */
export function mountPixelStage(container: HTMLElement): StageHandle {
  let destroyed = false;
  let initialized = false;
  const app = new Application();

  void app
    .init({
      resizeTo: container,
      background: "#0f172a",
      antialias: false,
      roundPixels: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    })
    .then(() => {
      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }

      initialized = true;
      container.replaceChildren(app.canvas);

      const podium = new Graphics();
      podium.rect(24, 24, 96, 48).fill("#f59e0b");
      podium.rect(28, 28, 88, 40).fill("#1e293b");
      app.stage.addChild(podium);
    });

  return {
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (initialized) {
        app.destroy(true, { children: true });
      }
    },
  };
}
