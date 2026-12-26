// @로 부르는 말. 첫 화면과 방이 같은 규칙으로 읽는다(FORUM-016).

/** 글에서 부른 AI. "꼼꼼한 코덱스"를 "꼼꼼한"으로 읽지 않게 긴 이름이 먼저다. */
export function calledIn<T extends { name: string }>(
  text: string,
  ais: readonly T[],
): T | undefined {
  return [...ais]
    .sort((a, b) => b.name.length - a.name.length)
    .find(({ name }) => ` ${text.replaceAll("\n", " ")}`.includes(` @${name}`));
}
