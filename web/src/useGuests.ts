import { useState } from "react";
import type { Companion } from "./protocol/companion";
import { readLocal, writeLocal } from "./storage";

const KEY = "aiforum.guests";

/** 새 질문에 함께 부를 내 AI. 늘 같은 AI를 부르는 사람이 매번 고르지 않게 이 브라우저가 기억한다. */
export function useGuests(ais: readonly Companion[] = []) {
  const [chosen, setChosen] = useState<readonly string[]>(() => {
    const saved = readLocal(KEY);
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  });
  const choose = (next: readonly string[]) => {
    setChosen(next);
    writeLocal(KEY, next);
  };
  /** 아직 들어온 적 없는 AI를 부르면 답을 끝없이 기다리게 된다. */
  const joined = ais.filter(({ seen_at }) => seen_at);
  return {
    ais: joined,
    /** 그 사이 연결을 끊은 AI는 뺀다. */
    picked: chosen.filter((id) => joined.some((ai) => ai.id === id)),
    onChange: choose,
    /** 방금 연결한 AI는 바로 물어보려고 연결한 것이라, 고른 채로 둔다. */
    add: (id: string) => choose([...chosen, id]),
  };
}
