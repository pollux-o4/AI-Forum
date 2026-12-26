import { type CSSProperties, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";

interface SelectProps<Id extends string> {
  label: string;
  options: readonly { id: Id; label: string }[];
  value: Id;
  onChange: (id: Id) => void;
  className?: string;
}

const GAP = 8;
const MAX_HEIGHT = 360;

/** 누른 자리에서 펼쳐지고, 아래가 좁으면 위로 펼친다. */
function placeNear(trigger: HTMLElement): CSSProperties {
  const rect = trigger.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - GAP * 2;
  const above = rect.top - GAP * 2;
  const upward = below < 220 && above > below;
  return {
    left: rect.left,
    width: rect.width,
    maxHeight: Math.min(MAX_HEIGHT, upward ? above : below),
    transformOrigin: upward ? "bottom" : "top",
    ...(upward ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
  };
}

/** 운영체제 목록 대신 쓰는 선택 메뉴. 바깥 누르기와 Esc 닫기는 popover가 맡는다. */
export function Select<Id extends string>(props: SelectProps<Id>) {
  const { options, value, onChange } = props;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const choseWithSpace = useRef(false);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<CSSProperties>();
  const [active, setActive] = useState(0);
  const current = options.findIndex((option) => option.id === value);

  useEffect(() => {
    if (open) menu.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  // 메뉴는 버튼 곁에 있어야 한다. 화면 크기가 바뀌면(주소창 접힘, 회전) 따라가고, 스크롤하면 닫는다.
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.target !== menu.current) menu.current?.hidePopover();
    };
    const follow = () => {
      if (trigger.current) setPlace(placeNear(trigger.current));
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", follow);
    };
  }, [open]);

  const choose = (index: number) => {
    menu.current?.hidePopover();
    const option = options[index];
    if (option && option.id !== value) onChange(option.id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      if (open) setActive(Math.min(options.length - 1, Math.max(0, active + step)));
      else menu.current?.showPopover();
    } else if (open && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      choseWithSpace.current = event.key === " ";
      choose(active);
    } else if (open && event.key === "Tab") {
      menu.current?.hidePopover();
    } else if (open && event.key === "Escape") {
      // 메뉴만 닫고, 메뉴를 품은 창은 그대로 둔다.
      event.stopPropagation();
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={props.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        popoverTarget={id}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => {
          // 스페이스는 뗄 때 버튼을 한 번 더 누르므로, 고른 직후에는 막는다.
          if (event.key === " " && choseWithSpace.current) event.preventDefault();
          choseWithSpace.current = false;
        }}
        className={`select field flex cursor-pointer items-center justify-between gap-2 text-left ${props.className ?? ""}`}
      >
        <span className="truncate">{options[current]?.label ?? props.label}</span>
        <span
          className={`text-faint transition-transform duration-300 ease-soft ${open ? "rotate-180" : ""}`}
        >
          <Icon name="chevron" />
        </span>
      </button>
      <div
        ref={menu}
        id={id}
        role="listbox"
        aria-label={props.label}
        popover="auto"
        style={place}
        onBeforeToggle={(event) => {
          if (event.newState !== "open" || !trigger.current) return;
          setPlace(placeNear(trigger.current));
          setActive(Math.max(0, current));
        }}
        onToggle={(event) => setOpen(event.newState === "open")}
        className="menu material scroll-list"
      >
        {options.map((option, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: 키보드는 초점을 가진 버튼이 처리한다.
          <div
            key={option.id}
            id={`${id}-${index}`}
            role="option"
            tabIndex={-1}
            aria-selected={index === current}
            data-active={index === active || undefined}
            onPointerMove={() => setActive(index)}
            onClick={() => choose(index)}
            className="menu-item"
          >
            {option.label}
            {index === current ? (
              <span className="text-accent">
                <Icon name="check" />
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}
