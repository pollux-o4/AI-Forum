import {
  CHARACTER_ACTION_STATES,
  type CharacterActionState,
  type Participant,
  type SessionSnapshot,
  type SpeechAct,
  type StageEvent,
} from "../../protocol/forum";
import type { RGB } from "../raster/surface";

interface SpeechActEffectSpec {
  kind: "spark" | "pulse" | "ring" | "wave" | "none";
  color: RGB;
  heatBoost: number;
}

export const SPEECH_ACT_EFFECTS: Record<SpeechAct, SpeechActEffectSpec> = {
  rebuttal: { kind: "spark", color: [239, 68, 68], heatBoost: 14 },
  evidence: { kind: "pulse", color: [34, 211, 238], heatBoost: 8 },
  synthesis: { kind: "ring", color: [16, 185, 129], heatBoost: 10 },
  claim: { kind: "wave", color: [245, 158, 11], heatBoost: 9 },
  question: { kind: "wave", color: [167, 139, 250], heatBoost: 6 },
  frame: { kind: "pulse", color: [251, 191, 36], heatBoost: 5 },
  present: { kind: "pulse", color: [56, 189, 248], heatBoost: 6 },
  answer: { kind: "ring", color: [52, 211, 153], heatBoost: 7 },
  concession: { kind: "none", color: [148, 163, 184], heatBoost: -4 },
};

const isActionState = (value: string): value is CharacterActionState =>
  (CHARACTER_ACTION_STATES as readonly string[]).includes(value);

/**
 * TWIN-001: Pure helper deriving each participant's pixel-stage action state
 * from the latest SessionSnapshot and an optional active/bookmarked StageEvent.
 */
export function deriveCharacterStates(
  snapshot: SessionSnapshot | null,
  activeEvent: StageEvent | null,
): Record<string, CharacterActionState> {
  const states: Record<string, CharacterActionState> = {};
  if (!snapshot) return states;

  const participants: readonly Participant[] = snapshot.session.participants;
  const latestEvent =
    activeEvent ??
    (snapshot.stage_events && snapshot.stage_events.length > 0
      ? snapshot.stage_events[snapshot.stage_events.length - 1]
      : null);

  const stage = latestEvent?.stage ?? snapshot.session.current_stage;

  for (const participant of participants) {
    if (stage === "keynote") {
      states[participant.id] =
        participant.role === "keynote_speaker"
          ? "speaking"
          : participant.role === "audience"
            ? "listening"
            : "noting";
    } else if (stage === "presentation") {
      states[participant.id] =
        participant.role === "presenter"
          ? "speaking"
          : participant.role === "moderator"
            ? "noting"
            : "listening";
    } else if (stage === "panel") {
      states[participant.id] =
        participant.role === "guest_panelist" || participant.role === "presenter"
          ? "thinking"
          : "listening";
    } else {
      states[participant.id] = participant.role === "audience" ? "raising_hand" : "listening";
    }
  }

  if (!latestEvent) {
    if (snapshot.session.status !== "draft") return states;
    // 시작 전에는 아무도 말하지 않는다.
    return Object.fromEntries(participants.map(({ id }) => [id, "listening" as const]));
  }

  // 발언자는 한 명이다. 단계 기본값으로 말하던 배우는 실제 발언이 생기면 듣는 쪽이 된다.
  for (const [id, state] of Object.entries(states)) {
    if (state === "speaking") states[id] = "listening";
  }
  if (latestEvent.speaker_id in states || participants.length === 0) {
    states[latestEvent.speaker_id] = "speaking";
  }

  if (
    latestEvent.speech_act === "rebuttal" &&
    latestEvent.target_id &&
    latestEvent.target_id !== latestEvent.speaker_id
  ) {
    states[latestEvent.target_id] = "rebuttal_ready";
  } else if (latestEvent.speech_act === "synthesis") {
    for (const participant of participants) {
      if (participant.id !== latestEvent.speaker_id) {
        states[participant.id] = "applauding";
      }
    }
  } else if (
    latestEvent.speech_act === "question" &&
    latestEvent.target_id &&
    latestEvent.target_id !== latestEvent.speaker_id
  ) {
    states[latestEvent.target_id] = "thinking";
  } else if (latestEvent.speech_act === "evidence") {
    for (const participant of participants) {
      if (participant.id !== latestEvent.speaker_id && participant.role !== "audience") {
        states[participant.id] = "noting";
      }
    }
  }

  const reactions = latestEvent.choreography?.reactions;
  if (reactions) {
    for (const [participantId, rawReaction] of Object.entries(reactions)) {
      if (isActionState(rawReaction)) {
        states[participantId] = rawReaction;
      }
    }
  }

  return states;
}
