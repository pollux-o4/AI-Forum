import { type ReactNode, useState } from "react";

type MobileTab = "qa" | "timeline" | "intervention";

interface MobileDrawerProps {
  qaPane: ReactNode;
  timelinePane: ReactNode;
  interventionPane: ReactNode;
  defaultTab?: MobileTab;
}

const TABS: readonly { id: MobileTab; label: string }[] = [
  { id: "qa", label: "Q&A" },
  { id: "timeline", label: "타임라인" },
  { id: "intervention", label: "간섭" },
];

export function MobileDrawer({
  qaPane,
  timelinePane,
  interventionPane,
  defaultTab = "qa",
}: MobileDrawerProps) {
  const [activeTab, setActiveTab] = useState<MobileTab>(defaultTab);

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 overflow-x-hidden lg:hidden">
      <div
        role="tablist"
        aria-label="모바일 포럼 패널"
        className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950/90 p-1"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`cursor-pointer rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="min-w-0 w-full overflow-x-hidden">
        {activeTab === "qa" ? qaPane : activeTab === "timeline" ? timelinePane : interventionPane}
      </div>
    </div>
  );
}
