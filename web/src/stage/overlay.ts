// 무대 위 DOM 층: 선명한 글자, 화면 낭독기, 끌기·키보드 입력(TWIN-002). 위치 이동은 transform만 쓴다.
import { shortName } from "../protocol/labels";
import type { DropIntent, Mark, Point } from "./cast/blocking";
import { PODIUM } from "./cast/blocking";
import { clamp, LOGICAL_H, LOGICAL_W } from "./raster/surface";
import type { ScreenStyle } from "./venues/venue";

const DRAG_THRESHOLD_PX = 4;
const KEY_STEP = 8;
const KEY_MOVES: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -KEY_STEP, y: 0 },
  ArrowRight: { x: KEY_STEP, y: 0 },
  ArrowUp: { x: 0, y: -KEY_STEP },
  ArrowDown: { x: 0, y: KEY_STEP },
};

interface OverlayEvents {
  onSelect(id: string): void;
  onHold(id: string, at: Point): void;
  onDrop(id: string): void;
  onCancel(id: string): void;
  onHome(id: string): void;
  positionOf(id: string): Point | null;
}

function el(tag: string, className: string, parent: HTMLElement): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

/** 마지막으로 적은 값. 프레임마다 DOM을 되읽지 않고 바뀐 것만 쓴다. */
const written = new WeakMap<HTMLElement, { x: number; y: number; text: string }>();
function lastWritten(node: HTMLElement) {
  let last = written.get(node);
  if (!last) {
    last = { x: Number.NaN, y: Number.NaN, text: "" };
    written.set(node, last);
  }
  return last;
}
function moveTo(node: HTMLElement, x: number, y: number): void {
  const last = lastWritten(node);
  if (last.x === x && last.y === y) return;
  last.x = x;
  last.y = y;
  node.style.transform = `translate(${((x / LOGICAL_W) * 100).toFixed(2)}cqw, ${((y / LOGICAL_H) * 100).toFixed(2)}cqh)`;
}
function setText(node: HTMLElement, text: string): void {
  const last = lastWritten(node);
  if (last.text === text) return;
  last.text = text;
  node.textContent = text;
}

export class StageOverlay {
  private readonly root: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly screenTitle: HTMLElement;
  private readonly screenBody: HTMLElement;
  private readonly podium: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly live: HTMLElement;
  private readonly actors = new Map<string, HTMLElement>();
  /** 키보드로 자리를 고르는 중인 배우. */
  private placing: string | null = null;

  constructor(
    host: HTMLElement,
    private readonly events: OverlayEvents,
  ) {
    this.root = el("div", "stage-overlay", host);
    this.screen = el("div", "stage-screen", this.root);
    this.screen.setAttribute("aria-hidden", "true");
    this.screenTitle = el("strong", "", this.screen);
    this.screenBody = el("span", "", this.screen);
    this.podium = el("div", "stage-zone", this.root);
    this.podium.setAttribute("aria-hidden", "true");
    setText(this.podium, "발언대");
    moveTo(this.podium, PODIUM.x, PODIUM.y);
    this.tip = el("div", "stage-tip", this.root);
    this.tip.setAttribute("aria-hidden", "true");
    this.live = el("div", "sr-only", this.root);
    this.live.setAttribute("aria-live", "polite");
  }

  setScreen(style: ScreenStyle, title: string, body: string): void {
    setText(this.screenTitle, title);
    setText(this.screenBody, body);
    if (this.screen.dataset.accent === style.accent) return;
    this.screen.dataset.accent = style.accent;
    const { x, y, w, h } = style;
    this.screen.style.cssText = `left:${(x / LOGICAL_W) * 100}%;top:${(y / LOGICAL_H) * 100}%;width:${(w / LOGICAL_W) * 100}%;height:${(h / LOGICAL_H) * 100}%;--accent:${style.accent}`;
  }

  setCast(marks: readonly Mark[]): void {
    const wanted = new Set(marks.map((mark) => mark.participant.id));
    for (const [id, node] of this.actors) {
      if (wanted.has(id)) continue;
      node.remove();
      this.actors.delete(id);
    }
    for (const { participant } of marks) {
      const node = this.actors.get(participant.id) ?? this.createActor(participant.id);
      setText(node.firstElementChild as HTMLElement, shortName(participant.name));
    }
  }

  place(id: string, x: number, y: number, status: string, speaking: boolean): void {
    const node = this.actors.get(id);
    if (!node) return;
    moveTo(node, x, y);
    if (node.dataset.status === status) return;
    node.dataset.status = status;
    node.classList.toggle("is-speaking", speaking);
    const name = node.firstElementChild?.textContent ?? "";
    node.setAttribute(
      "aria-label",
      `${name}, ${status}. Enter로 정보 보기, 방향키로 이동, Home으로 원래 자리.`,
    );
  }

  /** 들고 있는 배우와, 지금 놓으면 일어날 일을 보여 준다. */
  showIntent(held: { id: string; at: Point; intent: DropIntent; label: string } | null): void {
    this.root.classList.toggle("is-holding", held !== null);
    this.podium.classList.toggle("is-hot", held?.intent.kind === "give_floor");
    const rival = held?.intent.kind === "rebut" ? held.intent.opponentId : null;
    for (const [id, node] of this.actors) {
      node.classList.toggle("is-held", id === held?.id);
      node.classList.toggle("is-hot", id === rival);
    }
    if (!held) return;
    setText(this.tip, held.label);
    // 가장자리에서도 안내가 잘리지 않게 무대 안쪽으로 당긴다.
    moveTo(this.tip, clamp(held.at.x, 62, LOGICAL_W - 62), held.at.y - 76);
    if (this.placing) this.announce(held.label);
  }

  announce(message: string): void {
    setText(this.live, message);
  }

  destroy(): void {
    this.root.remove();
  }

  private createActor(id: string): HTMLElement {
    const node = el("button", "stage-actor", this.root) as HTMLButtonElement;
    node.type = "button";
    el("span", "", node);
    this.bindPointer(node, id);
    this.bindKeyboard(node, id);
    this.actors.set(id, node);
    return node;
  }

  private bindPointer(node: HTMLElement, id: string): void {
    let start: { x: number; y: number; origin: Point } | null = null;
    let dragging = false;
    let suppressClick = false;

    node.addEventListener("pointerdown", (event) => {
      const origin = this.events.positionOf(id);
      if (event.button !== 0 || !origin || start) return;
      start = { x: event.clientX, y: event.clientY, origin };
      dragging = false;
      suppressClick = false;
      node.setPointerCapture(event.pointerId);
    });
    node.addEventListener("pointermove", (event) => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      dragging = true;
      const rect = this.root.getBoundingClientRect();
      this.events.onHold(id, {
        x: start.origin.x + (dx / rect.width) * LOGICAL_W,
        y: start.origin.y + (dy / rect.height) * LOGICAL_H,
      });
    });
    const finish = (commit: boolean) => () => {
      if (!start) return;
      start = null;
      suppressClick = dragging;
      if (!dragging) return;
      dragging = false;
      if (commit) this.events.onDrop(id);
      else this.events.onCancel(id);
    };
    node.addEventListener("pointerup", finish(true));
    node.addEventListener("pointercancel", finish(false));
    node.addEventListener("lostpointercapture", finish(false));
    node.addEventListener("keydown", (event) => {
      if (event.key === "Escape") finish(false)();
    });
    node.addEventListener("click", (event) => {
      // 키보드로 누른 click(detail 0)은 끌기의 뒤처리가 아니다.
      if (suppressClick && event.detail > 0) suppressClick = false;
      else if (this.placing !== id) this.events.onSelect(id);
    });
  }

  private bindKeyboard(node: HTMLElement, id: string): void {
    const cancel = () => {
      if (this.placing !== id) return;
      this.placing = null;
      this.events.onCancel(id);
    };
    node.addEventListener("keydown", (event) => {
      const move = KEY_MOVES[event.key];
      const at = this.events.positionOf(id);
      if (move && at) {
        event.preventDefault();
        this.placing = id;
        this.events.onHold(id, { x: at.x + move.x, y: at.y + move.y });
      } else if (event.key === "Enter" && this.placing === id) {
        event.preventDefault();
        this.placing = null;
        this.events.onDrop(id);
      } else if (event.key === "Home") {
        event.preventDefault();
        this.placing = null;
        this.events.onHome(id);
      } else if (event.key === "Escape") {
        cancel();
      }
    });
    node.addEventListener("blur", cancel);
  }
}
