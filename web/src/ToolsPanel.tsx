import type { ComponentProps } from "react";
import { InterventionBar } from "./hud/InterventionBar";
import { InvitePanel } from "./hud/InvitePanel";

interface ToolsPanelProps {
  invite: ComponentProps<typeof InvitePanel>;
  intervene: ComponentProps<typeof InterventionBar>;
}

/** 사회자 도구 탭. 열 때 불러온다. */
export function ToolsPanel({ invite, intervene }: ToolsPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <InterventionBar {...intervene} />
      <InvitePanel {...invite} />
    </div>
  );
}
