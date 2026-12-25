import { useState } from "react";
import { KIND_LABELS, type Space, type SpaceKind } from "../protocol/home";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { SpaceCard } from "./SpaceCard";

/** 넓은 화면에서 새 방 카드와 함께 세 칸씩 떨어지는 양. */
const FIRST = 8;
const MORE = 9;

interface SpaceListProps {
  spaces: readonly Space[];
  now: number;
  /** 분석처럼 주소가 없는 것은 undefined. */
  hrefOf: (space: Space) => string | undefined;
  newRoomHref: string;
  onOpen: (space: Space) => void;
  onRemove: (space: Space) => void;
}

/** 하던 것들. 순서는 서버가 정한다: 내 차례가 먼저, 그다음 최근 순. */
export function SpaceList(props: SpaceListProps) {
  const { spaces, now, hrefOf, onOpen, onRemove } = props;
  const [filter, setFilter] = useState<SpaceKind | "all">("all");
  const [shown, setShown] = useState(FIRST);
  const kinds = [...new Set(spaces.map(({ kind }) => kind))].sort();
  // 고른 종류의 마지막 하나를 지우면 전체로 돌아간다.
  const active = filter !== "all" && kinds.includes(filter) ? filter : "all";
  const chosen = active === "all" ? spaces : spaces.filter(({ kind }) => kind === active);

  /** 서버가 넣어 둔 예시만 있다. 아직 이어서 할 것이 없다. */
  const newcomer =
    spaces.length === 0 ||
    (spaces.length === 1 && spaces[0].kind === "forum" && spaces[0].status === "draft");

  return (
    <section aria-labelledby="spaces" className="flex flex-col gap-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 id="spaces" className="text-xl font-bold tracking-[-0.02em]">
          {newcomer ? "먼저 둘러보세요" : "이어서 하기"}
        </h2>
        {kinds.length > 1 ? (
          <div className="w-full sm:w-80">
            <Segmented
              label="종류"
              options={[
                { id: "all", label: "전체" },
                ...kinds.map((id) => ({ id, label: KIND_LABELS[id] })),
              ]}
              value={active}
              onChange={(next) => {
                setFilter(next);
                setShown(FIRST);
              }}
            />
          </div>
        ) : null}
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {chosen.slice(0, shown).map((space) => (
          <SpaceCard
            key={`${space.kind}:${space.id}`}
            space={space}
            now={now}
            href={hrefOf(space)}
            onOpen={() => onOpen(space)}
            onRemove={() => onRemove(space)}
          />
        ))}
        <li className="space-card space-new">
          <span aria-hidden="true" className="space-cover">
            <Icon name="plus" size={28} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1 self-center sm:self-auto">
            <h3 className="title">
              <a href={props.newRoomHref} className="space-link">
                내 AI 방 만들기
              </a>
            </h3>
            <p className="text-sm leading-relaxed text-muted">
              쓰던 AI들을 한방에 불러 의논시키고 일을 맡깁니다.
            </p>
          </div>
        </li>
      </ul>
      {shown < chosen.length ? (
        <button
          type="button"
          onClick={() => setShown(shown + MORE)}
          className="btn self-center px-6"
        >
          {chosen.length - shown}개 더 보기
        </button>
      ) : null}
    </section>
  );
}
