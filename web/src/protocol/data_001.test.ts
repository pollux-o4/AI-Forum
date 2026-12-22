import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARTIFACT_KEYS,
  CHARACTER_ACTION_STATES,
  CONTRIBUTION_KINDS,
  CONTROL_MODES,
  type Decision,
  ENGINES,
  EXECUTION_MODES,
  FORUM_STAGES,
  type ForumBlueprint,
  type ForumProceedings,
  FRAME_AUTHORS,
  INTERVENTION_KINDS,
  type IssueSummary,
  PARTICIPANT_ROLES,
  type Participant,
  PROTOCOL_SCHEMA_VERSION,
  prioritizeQaBoard,
  QA_ITEM_STATUSES,
  type QaBoardItem,
  QUESTION_KINDS,
  SESSION_STATUSES,
  type SessionSnapshot,
  SPEECH_ACTS,
  VENUE_THEMES,
  validateAdvance,
  validateIssueSummary,
  validateLineupDiversity,
  validateQaItem,
  WS_MESSAGE_TYPES,
  type WsMessage,
} from "./forum";

interface ForumProtocolSchema {
  "x-schema-version": string;
  $defs: Record<string, { enum?: readonly string[] }>;
}

const schemaPath = path.resolve(import.meta.dirname, "../../../schemas/forum-protocol.json");
const protocolSchema = JSON.parse(readFileSync(schemaPath, "utf8")) as ForumProtocolSchema;

const ENUM_PARITY: ReadonlyArray<[string, readonly string[]]> = [
  ["Stage", FORUM_STAGES],
  ["ExecutionMode", EXECUTION_MODES],
  ["ArtifactKey", ARTIFACT_KEYS],
  ["ControlMode", CONTROL_MODES],
  ["SessionStatus", SESSION_STATUSES],
  ["ParticipantRole", PARTICIPANT_ROLES],
  ["FrameAuthor", FRAME_AUTHORS],
  ["SpeechAct", SPEECH_ACTS],
  ["InterventionKind", INTERVENTION_KINDS],
  ["QuestionKind", QUESTION_KINDS],
  ["ContributionKind", CONTRIBUTION_KINDS],
  ["QaItemStatus", QA_ITEM_STATUSES],
  ["Engine", ENGINES],
  ["VenueTheme", VENUE_THEMES],
];

const OBJECT_DEFS = [
  "SchemaVersion",
  "PhaseSpec",
  "ForumBlueprint",
  "Perspective",
  "Participant",
  "DiscussionFrame",
  "Evidence",
  "Issue",
  "PresentationArtifact",
  "IssueSummary",
  "ReusableTurnState",
  "StageChoreography",
  "StageEvent",
  "Intervention",
  "AudienceContribution",
  "HigherOrderAnswer",
  "QaBoardItem",
  "ForumProceedings",
  "ForumSession",
  "Criterion",
  "OptionScore",
  "Option",
  "ExpertView",
  "Flip",
  "Decision",
  "SessionSnapshot",
] as const;

function buildFixture() {
  const participants: Participant[] = [
    {
      id: "p-1",
      name: "Presenter One",
      role: "presenter",
      subtopic: "Cost models",
      perspective: {
        domain: "economics",
        lens: "Incentive Design",
        stance: "cautious",
        provocation_level: 40,
      },
    },
    {
      id: "p-2",
      name: "Panelist Two",
      role: "guest_panelist",
      perspective: {
        domain: "governance",
        lens: "Institutional Resilience",
        stance: "assertive",
        provocation_level: 65,
      },
    },
  ];
  const blueprint: ForumBlueprint = {
    id: "bp-1",
    name: "Default Forum",
    phases: [
      {
        id: "phase-keynote",
        stage: "keynote",
        title: "Keynote",
        purpose: "Set frame",
        execution_mode: "sequential",
        required_artifact: "discussion_frame",
        allow_dynamic_next: false,
      },
      {
        id: "phase-present",
        stage: "presentation",
        title: "Presentation",
        purpose: "Share evidence",
        execution_mode: "blind_parallel",
        required_artifact: "presentation_evidence",
        allow_dynamic_next: true,
      },
      {
        id: "phase-panel",
        stage: "panel",
        title: "Panel",
        purpose: "Debate issues",
        execution_mode: "interactive_debate",
        required_artifact: "debate_positions",
        allow_dynamic_next: false,
      },
    ],
  };
  const frame = {
    id: "frame-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    framed_by: "user" as const,
    core_questions: ["How should multi-agent debates resolve conflicts?"],
    created_at: "2026-12-21T00:00:00Z",
  };
  const evidence = [
    {
      id: "ev-1",
      summary: "Blind parallel drafting reduces anchoring bias.",
      source_ref: "study-01",
    },
  ];
  const issues = [{ id: "iss-1", title: "Echo chamber risk", raised_by: "p-1" }];
  const issueSummary: IssueSummary = {
    id: "sum-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    speaker_id: "p-1",
    subtopic: "Cost models",
    summary: "Distinct lenses prevent groupthink.",
    evidence,
    issues,
    created_at: "2026-12-21T00:06:00Z",
  };
  const qaItem: QaBoardItem = {
    id: "qa-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    issue_id: "iss-1",
    kind: "deeper_question",
    prompt: "How do we measure lens diversity?",
    contributions: [
      { id: "contrib-1", author_id: "aud-1", kind: "experience", body: "Failed in prod." },
    ],
    upvotes: 12,
    priority_score: 9.5,
    merged_from: [],
    status: "answered",
    answer: {
      speaker_id: "p-2",
      elevated_synthesis: "Combine blind parallel drafts with rebuttal.",
    },
  };
  const snapshot: SessionSnapshot = {
    session: {
      id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      topic: "AI-Forum protocol design",
      blueprint,
      current_phase_index: 0,
      current_stage: "keynote",
      control_mode: "auto_mode",
      status: "running",
      participants,
      frame,
      created_at: "2026-12-21T00:00:00Z",
      updated_at: "2026-12-21T00:15:00Z",
    },
    frame,
    issue_summaries: [issueSummary],
    qa_items: [qaItem],
  };
  return { participants, blueprint, issueSummary, qaItem, snapshot };
}

describe("data_001 schema parity", () => {
  it("matches schema version and all required $defs", () => {
    expect(protocolSchema["x-schema-version"]).toBe(PROTOCOL_SCHEMA_VERSION);
    for (const defName of [...OBJECT_DEFS, ...ENUM_PARITY.map(([k]) => k)]) {
      expect(protocolSchema.$defs[defName], `missing $def ${defName}`).toBeDefined();
    }
  });

  it.each(ENUM_PARITY)("matches %s enum verbatim with JSON Schema", (defName, values) => {
    expect(values).toEqual(protocolSchema.$defs[defName].enum);
  });
});

describe("data_001 decision contract (DATA-002)", () => {
  it("round-trips a decision with engine-tagged sessions and keeps the optional fields optional", () => {
    const decision: Decision = {
      topic: "메신저 교체",
      criteria: [
        { id: "speed", name: "속도", weight: 0.6 },
        { id: "trust", name: "신뢰", weight: 0.4 },
      ],
      options: [
        {
          id: "local",
          title: "로컬",
          summary: "기기에 둔다",
          scores: [
            { criterion_id: "speed", score: 4, reason: "빠르다" },
            { criterion_id: "trust", score: 5, reason: "데이터가 남는다" },
          ],
          total: 4.4,
        },
        {
          id: "cloud",
          title: "클라우드",
          summary: "서버에 둔다",
          scores: [
            { criterion_id: "speed", score: 5, reason: "가장 빠르다" },
            { criterion_id: "trust", score: 2, reason: "외부로 나간다" },
          ],
          total: 3.8,
        },
      ],
      recommended_id: "local",
      flips: [{ criterion_id: "speed", option_id: "cloud", from_share: 0.6, to_share: 0.75 }],
    };
    expect(JSON.parse(JSON.stringify(decision))).toEqual(decision);

    const { snapshot } = buildFixture();
    const withEngine: SessionSnapshot = {
      ...snapshot,
      session: { ...snapshot.session, engine: "light" },
    };
    expect(JSON.parse(JSON.stringify(withEngine)).session.engine).toBe("light");
    expect(snapshot.session.engine).toBeUndefined();
    const { frame } = snapshot;
    if (!frame) throw new Error("fixture must carry a frame");
    const proceedings: ForumProceedings = {
      id: "proc-1",
      session_id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      topic: "메신저 교체",
      frame,
      created_at: "2026-12-21T09:00:00Z",
      decision,
    };
    expect(JSON.parse(JSON.stringify(proceedings)).decision).toEqual(decision);
  });
});

describe("data_001 round-trip & validators", () => {
  it("round-trips SessionSnapshot through JSON", () => {
    const { snapshot } = buildFixture();
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });

  it("accepts valid lineup, advance, qa item, and issue summary", () => {
    const { participants, blueprint, qaItem, issueSummary } = buildFixture();
    expect(validateLineupDiversity(participants)).toBeNull();
    expect(validateAdvance(blueprint, 0, 1, { discussion_frame: true })).toBeNull();
    expect(validateQaItem({ ...qaItem, upvotes: 0 })).toBeNull();
    expect(validateIssueSummary(issueSummary)).toBeNull();
  });

  it.each([
    [
      "same lens",
      (ps: Participant[]) =>
        ps.map((p) => ({ ...p, perspective: { ...p.perspective, lens: "Same" } })),
      /distinct/i,
    ],
    [
      "provocation -1",
      (ps: Participant[]) => [
        { ...ps[0], perspective: { ...ps[0].perspective, provocation_level: -1 } },
        ps[1],
      ],
      /provocation_level/i,
    ],
    [
      "provocation 101",
      (ps: Participant[]) => [
        { ...ps[0], perspective: { ...ps[0].perspective, provocation_level: 101 } },
        ps[1],
      ],
      /provocation_level/i,
    ],
    ["empty id", (ps: Participant[]) => [{ ...ps[0], id: " " }, ps[1]], /id must not be empty/i],
  ])("rejects invalid lineup: %s", (_name, mutate, pattern) => {
    expect(validateLineupDiversity(mutate(buildFixture().participants))).toMatch(pattern);
  });

  it("allows provocation_level boundaries 0 and 100", () => {
    const [a, b] = buildFixture().participants;
    expect(
      validateLineupDiversity([
        { ...a, perspective: { ...a.perspective, provocation_level: 0 } },
        { ...b, perspective: { ...b.perspective, provocation_level: 100 } },
      ]),
    ).toBeNull();
  });

  it("rejects skipping a phase or advancing without required artifact", () => {
    const { blueprint } = buildFixture();
    expect(validateAdvance(blueprint, 0, 1, {})).toMatch(/missing required artifact/i);
    expect(validateAdvance(blueprint, 0, 2, { discussion_frame: true })).toMatch(/skip phase/i);
  });

  it.each([
    ["empty id", (s: IssueSummary) => ({ ...s, id: "" }), /id must not be empty/i],
    [
      "wrong schema_version",
      (s: IssueSummary) => ({ ...s, schema_version: "0.0.1" as typeof PROTOCOL_SCHEMA_VERSION }),
      /schema_version/i,
    ],
    ["empty evidence", (s: IssueSummary) => ({ ...s, evidence: [] }), /evidence/i],
    ["empty issues", (s: IssueSummary) => ({ ...s, issues: [] }), /issue/i],
  ])("rejects invalid issue summary: %s", (_name, mutate, pattern) => {
    expect(validateIssueSummary(mutate(buildFixture().issueSummary))).toMatch(pattern);
  });

  it("validates, sorts, and merges QA items", () => {
    const { qaItem } = buildFixture();
    expect(validateQaItem({ ...qaItem, upvotes: -1 })).toMatch(/non-negative/i);
    expect(validateQaItem({ ...qaItem, prompt: "" })).toMatch(/prompt/i);

    const higher: QaBoardItem = {
      ...qaItem,
      id: "qa-2",
      upvotes: qaItem.upvotes + 10,
      contributions: [
        ...(qaItem.contributions ?? []),
        { id: "c-extra", author_id: "aud-9", kind: "heuristic", body: "Extra" },
      ],
    };
    const tieRich: QaBoardItem = {
      ...qaItem,
      id: "qa-3",
      upvotes: qaItem.upvotes,
      contributions: [
        ...(qaItem.contributions ?? []),
        { id: "c-tie", author_id: "aud-2", kind: "belief", body: "Tie" },
      ],
    };
    const ranked = prioritizeQaBoard([qaItem, tieRich, higher]);
    expect(ranked.map((i) => i.id)).toEqual(["qa-2", "qa-3", "qa-1"]);

    const wsMsg: WsMessage<QaBoardItem> = {
      type: WS_MESSAGE_TYPES[0],
      session_id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      payload: qaItem,
      timestamp: "2026-12-21T09:00:00Z",
    };
    expect(wsMsg.type).toBe("snapshot");
    expect(CHARACTER_ACTION_STATES[0]).toBe("speaking");
  });
});
