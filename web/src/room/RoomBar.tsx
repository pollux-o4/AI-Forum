import type { Room } from "../protocol/room";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

const NEW_ROOM = "new";

interface RoomBarProps {
  rooms: readonly Room[];
  activeId: string;
  syncNotice?: string;
  onSelect: (id: string) => void;
  onNewRoom: () => void;
  onOpenSettings: () => void;
}

/** 포럼과 같은 자리에 같은 것: 이름, 다른 곳으로 가는 길, 설정. */
export function RoomBar(props: RoomBarProps) {
  const { rooms, activeId, syncNotice } = props;
  return (
    <header className="top-bar sticky top-0 z-30">
      <div className="mx-auto flex h-[var(--bar-height)] max-w-3xl items-center gap-2 px-4 pb-2">
        <img src="/icon.svg" alt="AI-Forum" className="h-9 w-9 shrink-0 rounded-[0.625rem]" />
        {rooms.length > 0 ? (
          <Select
            label="방 고르기"
            options={[
              ...rooms.map(({ id, title }) => ({ id, label: title })),
              { id: NEW_ROOM, label: "+ 새 방 만들기" },
            ]}
            value={activeId}
            onChange={(id) => (id === NEW_ROOM ? props.onNewRoom() : props.onSelect(id))}
            className="flex-1 bg-transparent px-3 font-semibold tracking-[-0.01em] sm:text-[1.0625rem]"
          />
        ) : (
          <span className="flex-1" />
        )}
        {syncNotice ? (
          <span role="status" className="flex items-center gap-2 text-[0.8125rem] text-muted">
            <span className="animate-breathe h-2 w-2 shrink-0 rounded-full bg-accent" />
            <span className="max-sm:sr-only">{syncNotice}</span>
          </span>
        ) : null}
        <a href="/" className="btn btn-plain">
          포럼
        </a>
        {rooms.length > 0 ? (
          <button
            type="button"
            aria-label="방 설정"
            onClick={props.onOpenSettings}
            className="btn btn-icon"
          >
            <Icon name="sliders" />
          </button>
        ) : null}
      </div>
    </header>
  );
}
