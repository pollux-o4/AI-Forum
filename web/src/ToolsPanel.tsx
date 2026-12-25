import { type ComponentProps, useEffect, useState } from "react";
import { InterventionBar } from "./hud/InterventionBar";
import { InvitePanel } from "./hud/InvitePanel";
import type { Guest } from "./protocol/account";

type InviteProps = ComponentProps<typeof InvitePanel>;

export interface ToolsProps {
  invite: Omit<InviteProps, "guests">;
  intervene: ComponentProps<typeof InterventionBar>;
  /** 이 포럼에 앉은 손님. 발언이 늘 때마다 다시 묻는다. */
  spoken: number;
  listGuests: () => Promise<Guest[]>;
}

/** 드물게 쓰는 진행 설정. */
export function ToolsPanel({ invite, intervene, spoken, listGuests }: ToolsProps) {
  const [guests, setGuests] = useState<readonly Guest[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 발언이 늘 때만 다시 읽는다.
  useEffect(() => {
    let stale = false;
    listGuests().then(
      (list) => !stale && setGuests(list),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [spoken]);
  return (
    <div className="flex flex-col gap-3">
      <InterventionBar {...intervene} />
      <InvitePanel {...invite} guests={guests} />
    </div>
  );
}
