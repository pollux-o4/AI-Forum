import { useEffect, useRef, useState } from "react";
import { ModeToggle } from "./hud/ModeToggle";
import { type ControlMode, DEFAULT_BLUEPRINT } from "./protocol/forum";
import { QaPreview } from "./qa/QaPreview";
import { mountPixelStage } from "./stage/pixelStage";

export function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<ControlMode>("auto_mode");

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const handle = mountPixelStage(container);
    return () => {
      handle.destroy();
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-50">AI-Forum</h1>
          <p className="text-xs text-slate-400">
            {DEFAULT_BLUEPRINT.map((item) => item.label).join(" → ")}
          </p>
        </div>
        <ModeToggle mode={mode} onModeChange={setMode} />
      </header>

      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {DEFAULT_BLUEPRINT.map((item) => (
          <li
            key={item.stage}
            className="rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2"
          >
            <p className="text-xs font-semibold text-amber-300">{item.label}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{item.purpose}</p>
          </li>
        ))}
      </ol>

      <div
        ref={stageRef}
        className="h-72 w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
      />

      <QaPreview />
    </main>
  );
}
