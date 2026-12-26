import type { Decision } from "../src/protocol/decision";
import type { Ask, Job, RoomAi, RoomView, Voice } from "../src/protocol/room";

export const NOW = Date.parse("2026-12-23T09:30:00Z");

export const pickle: RoomAi = {
  id: "ai-pickle",
  name: "피클",
  app: "claude",
  companion: "my-pickle",
  every: 1800,
  state: "called",
  seen_at: "2026-12-23T09:25:00Z",
};

export const muse: RoomAi = {
  id: "ai-muse",
  name: "뮤즈",
  app: "chatgpt",
  state: "working",
  seen_at: "2026-12-23T09:29:00Z",
};

export const roomAis: RoomAi[] = [pickle, muse];

export const roomNames: Record<string, string> = {
  [pickle.id]: pickle.name,
  [muse.id]: muse.name,
};

export const sampleDecision: Decision = {
  topic: "주말에 어디로 갈까?",
  criteria: [
    { id: "time", name: "이동 시간", weight: 0.5 },
    { id: "cost", name: "비용", weight: 0.5 },
  ],
  options: [
    {
      id: "gangneung",
      title: "강릉 당일치기",
      summary: "KTX로 빠르게 바다를 보고 옵니다.",
      scores: [
        { criterion_id: "time", score: 5, reason: "서울에서 2시간 안팎" },
        { criterion_id: "cost", score: 4, reason: "숙박비 없음" },
      ],
      total: 4.5,
    },
    {
      id: "gyeongju",
      title: "경주 1박 2일",
      summary: "유적지와 카페를 천천히 둘러봅니다.",
      scores: [
        { criterion_id: "time", score: 3, reason: "편도 2시간 반 이상" },
        { criterion_id: "cost", score: 3, reason: "숙박비 포함" },
      ],
      total: 3.0,
    },
  ],
  recommended_id: "gangneung",
  flips: [],
};

export const opinionVoice: Voice = {
  ai: muse.id,
  seq: 11,
  gist: "강릉은 KTX 시간이 넉넉해 당일치기로 부담이 적습니다.",
  more: true,
};

export const opinionAsk: Ask = {
  seq: 1,
  at: "2026-12-23T09:20:00Z",
  text: "이번 주말에 뭐 하면 좋을까?",
  stage: "opinion",
  stage_at: "2026-12-23T09:20:00Z",
  crew: [pickle.id, muse.id],
  opinions: [opinionVoice],
};

/** 한 쟁점은 받아들여졌고, 다른 하나는 아직 답을 기다린다. */
export const disputedAsk: Ask = {
  ...opinionAsk,
  stage: "reply",
  opinions: [
    { ...opinionVoice, evidence: ["https://www.letskorail.com/timetable"] },
    { ai: pickle.id, seq: 12, gist: "경주는 1박이면 여유롭지만 비용이 조금 더 듭니다." },
  ],
  rebuts: [
    { ai: pickle.id, seq: 13, on: 11, gist: "주말 오전 열차는 이미 매진이 많습니다.", more: true },
    { ai: muse.id, seq: 14, on: 12, gist: "비수기라 숙박비는 크게 들지 않습니다." },
  ],
  points: [
    {
      id: "13",
      title: "주말 오전 열차는 이미 매진이 많습니다.",
      raised_by: pickle.id,
      against: muse.id,
      status: "contested",
      stand: "7시 이전 열차는 아직 남아 있습니다.",
      stand_by: muse.id,
      evidence: ["https://www.letskorail.com/seats"],
      moves: 1,
      seq: 15,
    },
    {
      id: "14",
      title: "비수기라 숙박비는 크게 들지 않습니다.",
      raised_by: muse.id,
      against: pickle.id,
      status: "settled",
      stand: "맞습니다. 비용 차이는 작습니다.",
      stand_by: pickle.id,
      moves: 1,
      seq: 16,
    },
  ],
};

export const chooseAsk: Ask = {
  seq: 2,
  at: "2026-12-23T09:10:00Z",
  text: "주말에 어디로 갈까?",
  stage: "choose",
  stage_at: "2026-12-23T09:15:00Z",
  yours: true,
  crew: [pickle.id, muse.id],
  opinions: [
    opinionVoice,
    { ai: pickle.id, seq: 12, gist: "경주는 1박이면 여유롭지만 비용이 조금 더 듭니다." },
  ],
  decision: sampleDecision,
  plans: {
    gangneung: [
      { to: pickle.id, title: "KTX 시간표 확인", done_when: "오전 열차 2개" },
      { to: muse.id, title: "식당 3곳 추리기", done_when: "역 근처 목록" },
    ],
    gyeongju: [{ to: pickle.id, title: "숙소 후보 정리", done_when: "3곳 비교" }],
  },
};

export const assignedJob: Job = {
  to: muse.id,
  title: "역 근처 식당 3곳 추리기",
  done_when: "점심 후보 3곳",
  status: "assigned",
};

export const blockedJob: Job = {
  to: pickle.id,
  title: "KTX 좌석 예매 확인",
  done_when: "예매 가능 여부",
  status: "blocked",
  gist: "코레일 로그인이 필요해 더 진행하지 못했습니다.",
};

export const reportedJob: Job = {
  to: muse.id,
  title: "카페 동선 정리",
  done_when: "이동 경로",
  status: "reported",
  gist: "안목해변 기준 도보 15분 안쪽 2곳을 골랐습니다.",
  report: 21,
  more: true,
  evidence: ["https://example.com/map"],
};

export const workAsk: Ask = {
  seq: 3,
  at: "2026-12-23T08:50:00Z",
  text: "강릉 당일치기 준비해 줘",
  stage: "work",
  stage_at: "2026-12-23T09:00:00Z",
  yours: true,
  chosen: "gangneung",
  decision: sampleDecision,
  jobs: [assignedJob, blockedJob, reportedJob],
};

export const closedAsk: Ask = {
  seq: 4,
  at: "2026-12-22T15:00:00Z",
  text: "장보기 목록 정리해 줘",
  stage: "closed",
  stage_at: "2026-12-22T15:10:00Z",
  jobs: [
    {
      to: pickle.id,
      title: "장보기 목록 정리",
      done_when: "품목별 정리",
      status: "done",
      gist: "채소, 과일, 유제품으로 나눠 정리했습니다.",
    },
  ],
};

export const sampleRoomView: RoomView = {
  room: { id: "room-1", title: "주말 여행 방", auto: false },
  seq: 10,
  ais: roomAis,
  asks: [opinionAsk, chooseAsk, workAsk, closedAsk],
  names: roomNames,
  waits: { [opinionAsk.seq]: [pickle.id] },
  due: { [opinionAsk.seq]: "2026-12-23T10:00:00Z" },
};
