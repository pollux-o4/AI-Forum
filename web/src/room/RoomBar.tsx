import type { ReactNode } from "react";
import type { Room } from "../protocol/room";
import { AppBar } from "../ui/AppBar";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

const NEW_ROOM = "new";

interface RoomBarProps {
  rooms: readonly Room[];
  activeId: string;
  syncNotice?: string;
  onSelect: (id: string) => void;
  /** 새로 만드는 길의 이름. */
  newLabel: string;
  onNewRoom: () => void;
  onOpenSettings: () => void;
  /** 계정으로 가는 길. */
  account?: ReactNode;
}

/** 포럼과 같은 자리에 같은 것: 로비, 이름, 설정. */
export function RoomBar(props: RoomBarProps) {
  const { rooms } = props;
  return (
    <AppBar
      width="max-w-3xl"
      syncNotice={props.syncNotice}
      actions={
        <>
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
          <span className="contents max-sm:hidden">{props.account}</span>
        </>
      }
    >
      {rooms.length > 0 ? (
        <Select
          label="방 선택"
          options={[
            ...rooms.map(({ id, title }) => ({ id, label: title })),
            { id: NEW_ROOM, label: `+ ${props.newLabel}` },
          ]}
          value={props.activeId}
          onChange={(id) => (id === NEW_ROOM ? props.onNewRoom() : props.onSelect(id))}
          className="flex-1 bg-transparent px-3 font-semibold tracking-[-0.01em] sm:text-[1.0625rem]"
        />
      ) : null}
    </AppBar>
  );
}
