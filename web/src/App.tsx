import { useEffect, useRef, useState } from "react";
import { ModeToggle } from "./hud/ModeToggle";
import { type ControlMode, FORUM_STAGES, STAGE_LABELS } from "./protocol/forum";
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
            {FORUM_STAGES.map((stage) => STAGE_LABELS[stage]).join(" → ")}
          </p>
        </div>
        <ModeToggle mode={mode} onModeChange={setMode} />
      </header>

      <div
        ref={stageRef}
        className="h-72 w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
      />

      <QaPreview />
    </main>
  );
}
