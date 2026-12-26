// 누구에게 말하는지. 고르는 단추와 @가 같은 목록을 쓴다.
import type { Companion } from "../protocol/companion";
import type { RoomAi } from "../protocol/room";
import type { Visits } from "../protocol/visits";

export interface Recipient extends Visits {
  id: string;
  name: string;
  /** 서버가 깨울 수 없어, 앱이 확인하러 올 때 받는다. */
  away: boolean;
  /** 아직 방에 없어, 보낼 때 함께 초대한다. */
  outside?: boolean;
}

export function recipientsOf(
  ais: readonly RoomAi[],
  companions: readonly Companion[],
  roomLeft: boolean,
): Recipient[] {
  const here = new Set(ais.map(({ companion }) => companion));
  const outside = roomLeft ? companions.filter(({ id, seen_at }) => seen_at && !here.has(id)) : [];
  return [
    ...ais.map((ai) => ({ ...ai, away: Boolean(ai.companion) })),
    ...outside.map((ai) => ({ ...ai, away: true, outside: true })),
  ];
}

/** 이메일 주소처럼 글자 뒤에 붙은 @는 부르는 말이 아니다. */
const CALLING = /(^|\s)@([^@\n]*)$/;

/** 글 끝에 "@이름"을 적는 중이면, 이름이 맞는 AI. */
export function matchesOf(text: string, ais: readonly Recipient[]): Recipient[] {
  const name = CALLING.exec(text)?.[2];
  return name === undefined ? [] : ais.filter((ai) => ai.name.includes(name));
}

/** 적던 이름을 마저 채운다. */
export const completeCall = (text: string, { name }: Recipient): string =>
  text.replace(CALLING, `$1@${name} `);

/** 글에서 부른 AI. "꼼꼼한 코덱스"를 "꼼꼼한"으로 읽지 않게 긴 이름이 먼저다. */
export function calledIn(text: string, ais: readonly Recipient[]): Recipient | undefined {
  return [...ais]
    .sort((a, b) => b.name.length - a.name.length)
    .find(({ name }) => ` ${text.replaceAll("\n", " ")}`.includes(` @${name}`));
}

/** 부른 말을 뺀 내용. "@피클에게"처럼 조사가 붙었으면 문장이 깨지지 않게 그대로 둔다. */
export const withoutCall = (text: string, { name }: Recipient): string =>
  text
    .split(`@${name}`)
    .reduce((said, rest) => said + (/^(\s|$)/.test(rest) ? rest.trimStart() : `@${name}${rest}`));
