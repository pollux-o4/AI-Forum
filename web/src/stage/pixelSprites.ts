import type {
  CharacterActionState,
  Participant,
  SessionSnapshot,
  SpeechAct,
  StageEvent,
} from "../protocol/forum";

interface SpeechActEffectSpec {
  kind: "spark" | "pulse" | "ring" | "wave" | "none";
  color: string;
  heatBoost: number;
}

export function mapSpeechActEffect(act: SpeechAct): SpeechActEffectSpec {
  switch (act) {
    case "rebuttal":
      return { kind: "spark", color: "#ef4444", heatBoost: 14 };
    case "evidence":
      return { kind: "pulse", color: "#22d3ee", heatBoost: 8 };
    case "synthesis":
      return { kind: "ring", color: "#10b981", heatBoost: 10 };
    case "claim":
      return { kind: "wave", color: "#f59e0b", heatBoost: 9 };
    case "question":
      return { kind: "wave", color: "#a78bfa", heatBoost: 6 };
    case "frame":
      return { kind: "pulse", color: "#fbbf24", heatBoost: 5 };
    case "present":
      return { kind: "pulse", color: "#38bdf8", heatBoost: 6 };
    case "answer":
      return { kind: "ring", color: "#34d399", heatBoost: 7 };
    case "concession":
      return { kind: "none", color: "#94a3b8", heatBoost: -4 };
  }
}

function isValidActionState(value: string): value is CharacterActionState {
  return (
    value === "speaking" ||
    value === "listening" ||
    value === "noting" ||
    value === "raising_hand" ||
    value === "applauding" ||
    value === "thinking" ||
    value === "rebuttal_ready"
  );
}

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
    return states;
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
      if (isValidActionState(rawReaction)) {
        states[participantId] = rawReaction;
      }
    }
  }

  return states;
}
