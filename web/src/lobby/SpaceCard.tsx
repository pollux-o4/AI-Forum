import type { CSSProperties, ReactNode } from "react";
import { VENUE_ART } from "../hud/venueArt";
import { describeState, KIND_LABELS, type Space } from "../protocol/home";
import { describeSince } from "../protocol/time";
import { Avatar, hueOf } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

const FACES = 3;

/** 종류마다 다른 얼굴. 읽기 전에 무엇인지 알아본다. */
function Cover({ space }: { space: Space }): ReactNode {
  switch (space.kind) {
    case "forum":
      return (
        <img
          src={VENUE_ART[space.venue]}
          alt=""
          width={480}
          height={270}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      );
    case "room":
      return space.ais?.length ? (
        <span
          className="faces"
          style={{ "--from": hueOf(space.ais[0]), "--to": hueOf(space.title) } as CSSProperties}
        >
          {space.ais.slice(0, FACES).map((name) => (
            <Avatar key={name} name={name} />
          ))}
        </span>
      ) : (
        <Icon name="people" size={32} />
      );
    case "analysis":
      return <Icon name="document" size={32} />;
  }
}

interface SpaceCardProps {
  space: Space;
  now: number;
  /** 분석처럼 주소가 없는 것은 넘기지 않고 onOpen으로 연다. */
  href?: string;
  onOpen: () => void;
  onRemove: () => void;
}

/** 돌아갈 곳 하나. 카드 어디를 눌러도 열리고, 지우기만 따로 눌린다. */
export function SpaceCard({ space, now, href, onOpen, onRemove }: SpaceCardProps) {
  const title = <span className="line-clamp-2 wrap-anywhere">{space.title}</span>;
  return (
    <li className="space-card">
      <span aria-hidden="true" className="space-cover">
        <Cover space={space} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 self-center sm:self-auto">
        <h3 className="title">
          {href ? (
            <a href={href} className="space-link">
              {title}
            </a>
          ) : (
            <button type="button" onClick={onOpen} className="space-link">
              {title}
            </button>
          )}
        </h3>
        <p className={`text-sm ${space.yours ? "font-semibold text-accent" : "text-muted"}`}>
          {describeState(space)}
        </p>
        <p className="hint">
          {KIND_LABELS[space.kind]} · {describeSince(space.at, now)}
        </p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${space.title} 지우기`}
        className="btn btn-plain btn-icon space-remove text-faint"
      >
        <Icon name="trash" size={18} />
      </button>
    </li>
  );
}
