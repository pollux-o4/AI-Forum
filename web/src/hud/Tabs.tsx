import { type ReactNode, useId } from "react";
import { Segmented } from "../ui/Segmented";

interface TabsProps<Id extends string> {
  label: string;
  tabs: readonly { id: Id; label: string }[];
  active: Id;
  onChange: (id: Id) => void;
  children: ReactNode;
}

export function Tabs<Id extends string>(props: TabsProps<Id>) {
  const { tabs, active } = props;
  const panelId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Segmented
        label={props.label}
        options={tabs}
        value={active}
        onChange={props.onChange}
        controls={panelId}
      />
      <div
        key={active}
        id={panelId}
        role="tabpanel"
        aria-label={tabs.find((tab) => tab.id === active)?.label}
        className="animate-rise"
      >
        {props.children}
      </div>
    </div>
  );
}
