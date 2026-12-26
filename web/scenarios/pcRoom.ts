// 내 PC의 AI가 답하는 방. 실제로 코덱스에게 물어 받은 말을 줄여 담았다(FORUM-014).
import type { PcAi } from "../src/protocol/account";
import type { Companion } from "../src/protocol/companion";
import type { Ask, Post, RoomAi, RoomView } from "../src/protocol/room";

export const readyPc: PcAi[] = [
  { id: "pc-claude", name: "클로드", ready: true },
  { id: "pc-codex", name: "코덱스", ready: true },
];

export const signedOutPc: PcAi[] = [
  {
    id: "pc-claude",
    name: "클로드",
    ready: false,
    problem: "클로드 로그인이 만료됐어요. PC에서 다시 로그인해 주세요.",
    login: "claude auth login",
  },
  { id: "pc-codex", name: "코덱스", ready: true },
];

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** 한 번 연결해 둔 AI와, 아직 문장을 붙여 넣지 않은 AI. */
export const myAis: Companion[] = [
  { id: "ai-pickle", name: "피클", app: "pickle", seen_at: minutesAgo(12), every: 1800, rooms: 2 },
  { id: "ai-muse", name: "뮤즈", app: "muse", rooms: 0 },
];

const careful: RoomAi = {
  id: "a1",
  name: "꼼꼼한 클로드",
  app: "pc-claude",
  state: "resting",
  lens: "위험, 비용, 빠진 조건을 먼저 확인한다.",
};
const bold: RoomAi = {
  id: "a2",
  name: "과감한 코덱스",
  app: "pc-codex",
  state: "resting",
  lens: "가장 크게 나아질 방법과 새로운 선택지를 먼저 찾는다.",
};

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const working = (ai: RoomAi, seconds: number): RoomAi => ({
  ...ai,
  state: "working",
  since: ago(seconds),
});

const asked: Ask = {
  seq: 3,
  at: ago(40),
  text: "1월 둘째 주말에 서울에서 부모님과 1박 2일로 다녀올 곳을 정하고 일정표를 만들어 줘. 예산은 40만 원이고 운전은 2시간 이내야.",
  stage: "opinion",
  stage_at: ago(40),
  crew: [careful.id, bold.id],
};

const viewOf = (ask: Ask, ais: RoomAi[], waits: string[] = []): RoomView => ({
  room: { id: "room-pc", title: "1월 둘째 주말에 서울에서 부모님과 1박 2일…", auto: false },
  seq: 20,
  ais,
  asks: [ask],
  names: { [careful.id]: careful.name, [bold.id]: bold.name },
  waits: { [ask.seq]: waits },
  due: {},
});

const firstOpinion = {
  ai: careful.id,
  seq: 4,
  gist: "운전이 1시간 남짓이고 실내 볼거리가 많은 수원 화성행궁이 부모님께 가장 편해요.",
  more: true,
  evidence: ["https://www.suwon.go.kr/visitsuwon"],
};

/** 하나는 답했고 하나는 쓰는 중이다. */
export const pcThinking = viewOf(
  { ...asked, opinions: [firstOpinion] },
  [careful, working(bold, 32)],
  [bold.id],
);

/** 하나가 답하지 못해 남은 AI로 이어 간다. */
export const pcOneLeft = viewOf(
  {
    ...asked,
    opinions: [firstOpinion],
    stage: "brief",
    troubles: [
      {
        ai: bold.id,
        seq: 5,
        gist: "코덱스 사용 한도에 도달했어요. 한도가 다시 채워지면 이어서 할 수 있어요.",
      },
    ],
  },
  [working(careful, 12), bold],
  [careful.id],
);

/** 추천안을 정리하다 멈췄다. 모인 의견은 남아 있다. */
export const pcStuck = viewOf(
  {
    ...asked,
    opinions: [firstOpinion],
    stage: "brief",
    stuck: true,
    yours: true,
    troubles: [careful, bold].map((ai, index) => ({
      ai: ai.id,
      seq: 5 + index,
      gist: "코덱스에 요청이 몰려 답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    })),
  },
  [careful, bold],
);

const decided: Partial<Ask> = {
  opinions: [firstOpinion],
  chosen: "o1",
  decision: {
    topic: asked.text,
    criteria: [],
    options: [
      { id: "o1", title: "수원 화성행궁을 둘러보기", summary: "", scores: [], total: 4 },
      { id: "o2", title: "인천 개항장을 둘러보기", summary: "", scores: [], total: 3 },
    ],
    recommended_id: "o1",
    flips: [],
  },
};
const plan = {
  to: careful.id,
  title: "수원 1박 2일 일정표와 예산표 만들기",
  done_when: "운전 시간, 숙박비, 휴식 시간",
};

export const pcMaking = viewOf(
  { ...asked, ...decided, stage: "work", jobs: [{ ...plan, status: "assigned" }] },
  [working(careful, 47), bold],
);

export const pcReported = viewOf(
  {
    ...asked,
    ...decided,
    stage: "work",
    yours: true,
    jobs: [
      {
        ...plan,
        status: "reported",
        gist: "이틀 일정과 36만 원 예산표를 만들었어요. 토요일 숙소만 먼저 예약하세요.",
        report: 12,
        files: ["수원 1박 2일 일정표.md"],
        evidence: ["https://www.suwon.go.kr/visitsuwon"],
      },
    ],
  },
  [careful, bold],
);

const pickleAway: RoomAi = {
  id: "a3",
  name: "피클",
  app: "pickle",
  companion: "ai-pickle",
  state: "called",
  seen_at: minutesAgo(2),
  every: 300,
};
const talkOf = (asks: Ask[], ais: RoomAi[]): RoomView => ({
  ...viewOf(asks[0], ais),
  room: { id: "room-talk", title: "부모님과 1박 2일", auto: false },
  asks,
  names: { [careful.id]: careful.name, [bold.id]: bold.name, [pickleAway.id]: pickleAway.name },
});

/** 혼자 끝낼 수 있는 말에는 바로 답한다(FORUM-017). */
const plainAnswer: Ask = {
  seq: 3,
  at: ago(180),
  text: "부모님이 걷기 편한 곳은 어디야?",
  stage: "closed",
  stage_at: ago(170),
  lead: careful.id,
  jobs: [
    {
      to: careful.id,
      title: "",
      done_when: "",
      status: "done",
      gist: "수원 화성행궁이 가장 편해요.",
      text: "평지가 대부분이고 쉴 의자가 많아요.\n\n- 주차장에서 입구까지 3분\n- 휠체어 대여 가능\n- 한 바퀴 도는 데 1시간",
      report: 4,
      evidence: ["https://www.suwon.go.kr/visitsuwon"],
    },
  ],
};

/** 부른 AI가 자리에 없어, 있는 AI끼리 먼저 나눠 한다. */
const sharedAsk: Ask = {
  seq: 8,
  at: ago(45),
  text: "@피클 토요일 숙소 예약하고 일정이랑 예산도 짜 줘",
  stage: "work",
  stage_at: ago(38),
  lead: careful.id,
  says: {
    ai: careful.id,
    seq: 9,
    gist: "제가 예산을, 과감한 코덱스가 일정을 먼저 만들게요. 피클이 오면 예약을 이어 해요.",
  },
  jobs: [
    {
      to: careful.id,
      title: "예산표",
      done_when: "항목별 금액",
      status: "done",
      gist: "둘이서 36만 원이면 충분해요.",
      report: 10,
      files: ["예산표.md"],
    },
    { to: bold.id, title: "이틀 일정", done_when: "시간표", status: "assigned" },
    { to: pickleAway.id, title: "토요일 숙소 예약", done_when: "예약 번호", status: "assigned" },
  ],
};
const combinedAsk: Ask = {
  ...sharedAsk,
  stage: "closed",
  text: "일정이랑 예산을 짜 줘",
  says: { ai: careful.id, seq: 9, gist: "제가 예산을, 과감한 코덱스가 일정을 만들게요." },
  jobs: [
    ...(sharedAsk.jobs ?? []).slice(0, 2).map((job) => ({
      ...job,
      status: "done" as const,
      gist: job.gist ?? "이틀 일정을 시간별로 짰어요.",
    })),
    {
      to: careful.id,
      title: "결과를 하나로 정리",
      done_when: "",
      status: "done",
      combines: true,
      gist: "이틀 일정과 36만 원 예산을 한 장으로 합쳤어요. 토요일 숙소만 먼저 예약하세요.",
      report: 14,
      files: ["수원 1박 2일 계획.md"],
    },
  ],
};
const leadAsk: Ask = { ...plainAnswer, stage: "lead", at: ago(4), jobs: undefined };

export const talkLeading = talkOf([leadAsk], [working(careful, 4), bold]);
export const talkShared = talkOf(
  [plainAnswer, sharedAsk],
  [careful, working(bold, 38), pickleAway],
);
export const talkCombined = talkOf([plainAnswer, combinedAsk], [careful, bold]);
export const talkStuck = talkOf(
  [
    {
      ...leadAsk,
      stuck: true,
      yours: true,
      troubles: [{ ai: bold.id, seq: 5, gist: "코덱스 사용 한도에 도달했어요." }],
    },
  ],
  [careful, bold],
);

export const pcReport: Post = {
  from: careful.id,
  gist: "이틀 일정과 36만 원 예산표를 만들었어요.",
  files: [
    {
      name: "수원 1박 2일 일정표.md",
      content: `# 수원 1박 2일 일정표

토요일 숙소만 먼저 예약하면 나머지는 현장에서 정해도 돼요.

## 토요일

| 시간 | 할 일 | 비고 |
| --- | --- | --- |
| 10:00 | 서울 출발 | 운전 1시간 10분 |
| 11:30 | 화성행궁 관람 | 어른 2,000원 |
| 13:00 | 점심, 팔달문 갈비탕 | 1인 15,000원 |
| 15:00 | 숙소에서 휴식 | 온돌방 |

## 준비할 것

- [ ] 숙소 예약
- [ ] 부모님 상비약
- [x] 운전 경로 확인

> 눈이 오면 행궁 대신 수원시립미술관으로 바꾸세요.`,
    },
  ],
};
