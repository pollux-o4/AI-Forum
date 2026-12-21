import type { Graphics } from "pixi.js";
import type {
  CharacterActionState,
  Participant,
  ParticipantRole,
  SessionSnapshot,
  SpeechAct,
  StageEvent,
} from "../protocol/forum";

export interface SpritePalette {
  skin: string;
  hair: string;
  outfit: string;
  accent: string;
  outline: string;
}

export interface SpriteProvider {
  getPalette(role: ParticipantRole): SpritePalette;
  drawCharacter(
    graphics: Graphics,
    role: ParticipantRole,
    actionState: CharacterActionState,
    framePhase: number,
    scale: number,
  ): void;
}

export interface SpeechActEffectSpec {
  kind: "spark" | "pulse" | "ring" | "wave" | "none";
  color: string;
  heatBoost: number;
}

const ROLE_PALETTES: Record<ParticipantRole, SpritePalette> = {
  keynote_speaker: {
    skin: "#f3c6a5",
    hair: "#1e293b",
    outfit: "#b45309",
    accent: "#fbbf24",
    outline: "#0a0f1e",
  },
  presenter: {
    skin: "#f1c27d",
    hair: "#334155",
    outfit: "#0369a1",
    accent: "#38bdf8",
    outline: "#0a0f1e",
  },
  guest_panelist: {
    skin: "#e0ac69",
    hair: "#4c1d95",
    outfit: "#6d28d9",
    accent: "#c084fc",
    outline: "#0a0f1e",
  },
  moderator: {
    skin: "#f5cba7",
    hair: "#0f172a",
    outfit: "#047857",
    accent: "#34d399",
    outline: "#0a0f1e",
  },
  audience: {
    skin: "#d8b4a0",
    hair: "#1f2937",
    outfit: "#334155",
    accent: "#94a3b8",
    outline: "#0a0f1e",
  },
};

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

/**
 * Draws a crisp procedural pixel-art character centered around (0, 0) on an integer grid.
 */
export function drawPixelCharacter(
  graphics: Graphics,
  role: ParticipantRole,
  actionState: CharacterActionState,
  framePhase: number,
  scale = 3,
): void {
  const palette = ROLE_PALETTES[role];
  const px = (x: number, y: number, w: number, h: number, color: string, alpha = 1) => {
    graphics.rect(Math.round(x * scale), Math.round(y * scale), w * scale, h * scale).fill({
      color,
      alpha,
    });
  };

  graphics.clear();

  const bounce =
    actionState === "speaking" || actionState === "applauding"
      ? Math.round(Math.sin(framePhase * 6) * 0.6)
      : 0;

  // Ground shadow
  px(-5, 6, 10, 2, "#000000", 0.35);

  // Speaking spotlight aura
  if (actionState === "speaking") {
    px(-7, -11, 14, 18, palette.accent, 0.14);
  }

  // Legs
  px(-3, 2 + bounce, 2, 4, "#0f172a");
  px(1, 2 + bounce, 2, 4, "#0f172a");

  // Torso / outfit
  px(-4, -4 + bounce, 8, 6, palette.outfit);
  // Accent tie / badge / sash
  if (role === "keynote_speaker") {
    px(-1, -4 + bounce, 2, 5, palette.accent);
  } else if (role === "moderator") {
    px(-3, -3 + bounce, 6, 1, palette.accent);
  } else if (role === "presenter") {
    px(1, -3 + bounce, 2, 2, palette.accent);
  } else if (role === "guest_panelist") {
    px(-2, -3 + bounce, 4, 2, palette.accent);
  }

  // Arms
  const clapLift = actionState === "applauding" && Math.sin(framePhase * 10) > 0 ? -3 : 0;
  const leftArmY =
    actionState === "raising_hand" ? -8 : actionState === "applauding" ? -4 + clapLift : -3;
  const rightArmY = actionState === "applauding" ? -4 + clapLift : -3;
  px(-6, leftArmY + bounce, 2, 4, palette.outfit);
  px(4, rightArmY + bounce, 2, 4, palette.outfit);

  // Head
  px(-3, -10 + bounce, 6, 6, palette.skin);
  // Hair cap
  px(-4, -11 + bounce, 8, 2, palette.hair);
  if (role === "keynote_speaker" || role === "guest_panelist") {
    px(-4, -9 + bounce, 1, 3, palette.hair);
    px(3, -9 + bounce, 1, 3, palette.hair);
  }

  // Role accessories: glasses / headset
  if (role === "presenter" || role === "guest_panelist") {
    px(-2, -8 + bounce, 2, 1, "#e2e8f0");
    px(1, -8 + bounce, 2, 1, "#e2e8f0");
  }
  if (role === "moderator") {
    px(-4, -8 + bounce, 1, 2, palette.accent);
    px(-3, -6 + bounce, 2, 1, palette.accent);
  }

  // Eyes
  px(-2, -8 + bounce, 1, 1, palette.outline);
  px(1, -8 + bounce, 1, 1, palette.outline);

  // Mouth (animated when speaking)
  if (actionState === "speaking" && Math.sin(framePhase * 14) > 0) {
    px(-1, -6 + bounce, 2, 1, "#7f1d1d");
  } else {
    px(-1, -6 + bounce, 2, 1, "#9a3412", 0.5);
  }

  // Action overlays
  if (actionState === "noting") {
    px(4, -1 + bounce, 3, 4, "#f8fafc");
    px(5, 0 + bounce, 1, 2, "#38bdf8");
  } else if (actionState === "thinking") {
    const dotShift = Math.sin(framePhase * 4) > 0 ? 0 : -1;
    px(3, -13 + dotShift, 1, 1, "#cbd5e1");
    px(5, -14 + dotShift, 1, 1, "#f8fafc");
    px(7, -13 + dotShift, 1, 1, "#cbd5e1");
  } else if (actionState === "rebuttal_ready") {
    px(-1, -17 + bounce, 2, 4, "#ef4444");
    px(-1, -12 + bounce, 2, 1, "#fecaca");
  }
}

export const defaultSpriteProvider: SpriteProvider = {
  getPalette: (role) => ROLE_PALETTES[role],
  drawCharacter: drawPixelCharacter,
};
