import { Switch } from "@base-ui/react/switch";
import { motion } from "motion/react";
import type { ControlMode } from "../protocol/forum";

interface ModeToggleProps {
  mode: ControlMode;
  onModeChange: (mode: ControlMode) => void;
}

export function ModeToggle({ mode, onModeChange }: ModeToggleProps) {
  const isAuto = mode === "auto_mode";

  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2">
      <span className="text-xs font-medium text-slate-300">
        {isAuto ? "Auto Mode (사회 대리인)" : "직접 간섭 모드"}
      </span>
      <Switch.Root
        checked={isAuto}
        onCheckedChange={(checked) => onModeChange(checked ? "auto_mode" : "manual_intervention")}
        className="relative flex h-6 w-11 cursor-pointer items-center rounded-full bg-slate-700 p-0.5 transition-colors data-[checked]:bg-amber-500"
      >
        <Switch.Thumb className="block h-5 w-5 rounded-full bg-white shadow">
          <motion.span
            layout
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
            className="block h-full w-full rounded-full"
          />
        </Switch.Thumb>
      </Switch.Root>
    </div>
  );
}
