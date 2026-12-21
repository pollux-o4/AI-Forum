import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARTIFACT_KEYS,
  type ArtifactKey,
  type AudienceContribution,
  CHARACTER_ACTION_STATES,
  type CharacterActionState,
  CONTRIBUTION_KINDS,
  CONTROL_MODES,
  type ContributionKind,
  type ControlMode,
  type DiscussionFrame,
  type Evidence,
  EXECUTION_MODES,
  type ExecutionMode,
  FORUM_STAGES,
  type ForumBlueprint,
  type ForumPreset,
  type ForumProceedings,
  type ForumSession,
  type ForumStage,
  FRAME_AUTHORS,
  type FrameAuthor,
  type HigherOrderAnswer,
  INTERVENTION_KINDS,
  type Intervention,
  type InterventionKind,
  type Issue,
  type IssueSummary,
  MCP_TOOL_NAMES,
  type McpAgentBridge,
  type McpToolName,
  mergeQaItemsLocal,
  PARTICIPANT_ROLES,
  type Participant,
  type ParticipantRole,
  type PerfQualityTier,
  type PerfTelemetry,
  type Perspective,
  type PhaseSpec,
  PROTOCOL_SCHEMA_VERSION,
  type PresentationArtifact,
  prioritizeQaBoard,
  QA_ITEM_STATUSES,
  type QaBoardItem,
  type QaItemStatus,
  QUESTION_KINDS,
  type QuestionKind,
  type ReusableTurnState,
  SESSION_STATUSES,
  type SessionSnapshot,
  type SessionStatus,
  SPEECH_ACTS,
  type SpeechAct,
  type StageCharacterSelection,
  type StageChoreography,
  type StageEvent,
  VENUE_THEMES,
  type VenueTheme,
  validateAdvance,
  validateIssueSummary,
  validateLineupDiversity,
  validateQaItem,
  WS_MESSAGE_TYPES,
  type WsMessage,
  type WsMessageType,
} from "./forum";

interface JsonSchemaDef {
  enum?: readonly string[];
}

interface ForumProtocolSchema {
  "x-schema-version": string;
  $defs: Record<string, JsonSchemaDef>;
}

const schemaPath = path.resolve(import.meta.dirname, "../../../schemas/forum-protocol.json");
const protocolSchema = JSON.parse(readFileSync(schemaPath, "utf8")) as ForumProtocolSchema;

const EXPECTED_DEFS = [
  "SchemaVersion",
  "Stage",
  "ExecutionMode",
  "ArtifactKey",
  "ControlMode",
  "SessionStatus",
  "ParticipantRole",
  "FrameAuthor",
  "SpeechAct",
  "InterventionKind",
  "QuestionKind",
  "ContributionKind",
  "QaItemStatus",
  "McpToolName",
  "VenueTheme",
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
  "McpAgentBridge",
  "SessionSnapshot",
] as const;

describe("data_001 schema parity", () => {
  it("matches schema version and all required $defs in schemas/forum-protocol.json", () => {
    expect(protocolSchema["x-schema-version"]).toBe(PROTOCOL_SCHEMA_VERSION);
    for (const defName of EXPECTED_DEFS) {
      expect(protocolSchema.$defs[defName], `missing $def ${defName}`).toBeDefined();
    }
  });

  it("matches every enum array verbatim with JSON Schema", () => {
    const stageEnum: readonly ForumStage[] = FORUM_STAGES;
    const executionModeEnum: readonly ExecutionMode[] = EXECUTION_MODES;
    const artifactKeyEnum: readonly ArtifactKey[] = ARTIFACT_KEYS;
    const controlModeEnum: readonly ControlMode[] = CONTROL_MODES;
    const sessionStatusEnum: readonly SessionStatus[] = SESSION_STATUSES;
    const participantRoleEnum: readonly ParticipantRole[] = PARTICIPANT_ROLES;
    const frameAuthorEnum: readonly FrameAuthor[] = FRAME_AUTHORS;
    const speechActEnum: readonly SpeechAct[] = SPEECH_ACTS;
    const interventionKindEnum: readonly InterventionKind[] = INTERVENTION_KINDS;
    const questionKindEnum: readonly QuestionKind[] = QUESTION_KINDS;
    const contributionKindEnum: readonly ContributionKind[] = CONTRIBUTION_KINDS;
    const qaItemStatusEnum: readonly QaItemStatus[] = QA_ITEM_STATUSES;
    const mcpToolNameEnum: readonly McpToolName[] = MCP_TOOL_NAMES;
    const venueThemeEnum: readonly VenueTheme[] = VENUE_THEMES;

    expect(stageEnum).toEqual(protocolSchema.$defs.Stage.enum);
    expect(executionModeEnum).toEqual(protocolSchema.$defs.ExecutionMode.enum);
    expect(artifactKeyEnum).toEqual(protocolSchema.$defs.ArtifactKey.enum);
    expect(controlModeEnum).toEqual(protocolSchema.$defs.ControlMode.enum);
    expect(sessionStatusEnum).toEqual(protocolSchema.$defs.SessionStatus.enum);
    expect(participantRoleEnum).toEqual(protocolSchema.$defs.ParticipantRole.enum);
    expect(frameAuthorEnum).toEqual(protocolSchema.$defs.FrameAuthor.enum);
    expect(speechActEnum).toEqual(protocolSchema.$defs.SpeechAct.enum);
    expect(interventionKindEnum).toEqual(protocolSchema.$defs.InterventionKind.enum);
    expect(questionKindEnum).toEqual(protocolSchema.$defs.QuestionKind.enum);
    expect(contributionKindEnum).toEqual(protocolSchema.$defs.ContributionKind.enum);
    expect(qaItemStatusEnum).toEqual(protocolSchema.$defs.QaItemStatus.enum);
    expect(mcpToolNameEnum).toEqual(protocolSchema.$defs.McpToolName.enum);
    expect(venueThemeEnum).toEqual(protocolSchema.$defs.VenueTheme.enum);
  });
});

function buildFixture() {
  const perspectiveA: Perspective = {
    domain: "economics",
    lens: "Incentive Design",
    stance: "cautious",
    provocation_level: 40,
  };
  const perspectiveB: Perspective = {
    domain: "governance",
    lens: "Institutional Resilience",
    stance: "assertive",
    provocation_level: 65,
  };
  const participants: Participant[] = [
    {
      id: "p-1",
      name: "Presenter One",
      role: "presenter",
      subtopic: "Cost models",
      perspective: perspectiveA,
    },
    {
      id: "p-2",
      name: "Panelist Two",
      role: "guest_panelist",
      perspective: perspectiveB,
    },
  ];
  const phases: PhaseSpec[] = [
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
  ];
  const blueprint: ForumBlueprint = {
    id: "bp-1",
    name: "Default Forum",
    phases,
  };
  const frame: DiscussionFrame = {
    id: "frame-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    framed_by: "user",
    core_questions: ["How should multi-agent debates resolve conflicts?"],
    scope_and_rules: ["Cite evidence"],
    subtopics: ["Cost", "Trust"],
    tension_axes: ["Speed vs rigor"],
    created_at: "2026-12-21T00:00:00Z",
  };
  const evidence: Evidence = {
    id: "ev-1",
    summary: "Blind parallel drafting reduces anchoring bias.",
    source_ref: "study-01",
  };
  const issue: Issue = {
    id: "iss-1",
    title: "Echo chamber risk",
    description: "Same-lens panels converge prematurely.",
    raised_by: "p-1",
  };
  const presentation: PresentationArtifact = {
    id: "pres-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    speaker_id: "p-1",
    subtopic: "Cost models",
    monologue: "Full presentation monologue.",
    evidence: [evidence],
    issues: [issue],
    summary: "Summary of presentation.",
    created_at: "2026-12-21T00:05:00Z",
  };
  const issueSummary: IssueSummary = {
    id: "sum-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    speaker_id: "p-1",
    subtopic: "Cost models",
    summary: "Distinct lenses prevent groupthink.",
    evidence: [evidence],
    issues: [issue],
    created_at: "2026-12-21T00:06:00Z",
  };
  const turnState: ReusableTurnState = {
    participant_id: "p-1",
    turn_thread_id: "thr-1",
    turn_count: 2,
    memory_digest: "Retained evidence ev-1",
    active_claims: ["Blind parallel helps"],
  };
  const choreography: StageChoreography = {
    spotlight_id: "p-1",
    focus_target: "p-2",
    heat_delta: 5,
    reactions: { "p-2": "nod" },
  };
  const stageEvent: StageEvent = {
    id: "evt-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    seq: 1,
    phase_id: "phase-present",
    stage: "presentation",
    speaker_id: "p-1",
    speech_act: "present",
    target_id: "p-2",
    issue_id: "iss-1",
    summary: "Presented ev-1",
    body: "Detailed speech body.",
    inner_thought: "Need to address governance.",
    choreography,
    token_count: 42,
    timestamp: "2026-12-21T00:07:00Z",
  };
  const intervention: Intervention = {
    id: "int-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    kind: "inject_issue",
    target_id: "p-2",
    content: "Address long-term cost.",
    tone_offset: 1,
    payload: { priority: "high" },
    timestamp: "2026-12-21T00:08:00Z",
  };
  const contribution: AudienceContribution = {
    id: "contrib-1",
    author_id: "aud-1",
    kind: "experience",
    body: "We saw this fail in production.",
    created_at: "2026-12-21T00:09:00Z",
  };
  const answer: HigherOrderAnswer = {
    speaker_id: "p-2",
    convention_audit: "Assumes uniform incentives.",
    tradeoff_analysis: "Balances latency against rigor.",
    elevated_synthesis: "Combine blind parallel drafts with structured rebuttal.",
    referenced_contributions: ["contrib-1"],
    answered_at: "2026-12-21T00:10:00Z",
  };
  const qaItem: QaBoardItem = {
    id: "qa-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    issue_id: "iss-1",
    kind: "deeper_question",
    prompt: "How do we measure lens diversity?",
    contributions: [contribution],
    upvotes: 12,
    priority_score: 9.5,
    merged_from: [],
    status: "answered",
    answer,
    created_at: "2026-12-21T00:09:00Z",
    updated_at: "2026-12-21T00:10:00Z",
  };
  const proceedings: ForumProceedings = {
    id: "proc-1",
    session_id: "sess-1",
    schema_version: PROTOCOL_SCHEMA_VERSION,
    topic: "AI-Forum protocol design",
    frame,
    key_evidence: [evidence],
    issues: [issue],
    agreements: ["Use distinct lenses"],
    open_tradeoffs: ["Latency vs depth"],
    top_qa: [qaItem],
    spinoff_seed_topics: ["Dynamic panel summoning"],
    created_at: "2026-12-21T00:15:00Z",
  };
  const session: ForumSession = {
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
    proceedings,
    created_at: "2026-12-21T00:00:00Z",
    updated_at: "2026-12-21T00:15:00Z",
  };
  const bridge: McpAgentBridge = {
    schema_version: PROTOCOL_SCHEMA_VERSION,
    tool: "submit_issue_summary",
    session_id: "sess-1",
    participant_id: "p-1",
    request_id: "req-1",
    payload: { summary_id: "sum-1" },
    timestamp: "2026-12-21T00:06:00Z",
  };
  const snapshot: SessionSnapshot = {
    session,
    frame,
    issue_summaries: [issueSummary],
    stage_events: [stageEvent],
    qa_items: [qaItem],
    proceedings,
  };

  return {
    participants,
    blueprint,
    presentation,
    issueSummary,
    turnState,
    intervention,
    qaItem,
    bridge,
    snapshot,
  };
}

describe("data_001 round-trip serialization", () => {
  it("preserves full SessionSnapshot and standalone envelopes through JSON", () => {
    const { presentation, turnState, intervention, bridge, snapshot } = buildFixture();

    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
    expect(JSON.parse(JSON.stringify(presentation))).toEqual(presentation);
    expect(JSON.parse(JSON.stringify(turnState))).toEqual(turnState);
    expect(JSON.parse(JSON.stringify(intervention))).toEqual(intervention);
    expect(JSON.parse(JSON.stringify(bridge))).toEqual(bridge);
  });
});

describe("data_001, forum_001 & forum_003 validators", () => {
  it("accepts valid lineup, advance, qa item, and issue summary", () => {
    const { participants, blueprint, qaItem, issueSummary } = buildFixture();

    expect(validateLineupDiversity(participants)).toBeNull();
    expect(validateAdvance(blueprint, 0, 1, { discussion_frame: true })).toBeNull();
    expect(validateQaItem(qaItem)).toBeNull();
    expect(validateIssueSummary(issueSummary)).toBeNull();
  });

  it("rejects echo chamber single-lens lineup and invalid participant metadata", () => {
    const { participants } = buildFixture();
    const echoChamber: Participant[] = participants.map((p) => ({
      ...p,
      perspective: { ...p.perspective, lens: "Same Lens" },
    }));
    expect(validateLineupDiversity(echoChamber)).toMatch(/distinct/i);

    const outOfRangeProvocation: Participant[] = [
      {
        ...participants[0],
        perspective: { ...participants[0].perspective, provocation_level: 101 },
      },
      participants[1],
    ];
    expect(validateLineupDiversity(outOfRangeProvocation)).toMatch(/provocation_level/i);
  });

  it("rejects skipping a phase or advancing without required artifact", () => {
    const { blueprint } = buildFixture();

    expect(validateAdvance(blueprint, 0, 1, {})).toMatch(/missing required artifact/i);

    const threePhaseBlueprint: ForumBlueprint = {
      ...blueprint,
      phases: [
        ...blueprint.phases,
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
    expect(validateAdvance(threePhaseBlueprint, 0, 2, { discussion_frame: true })).toMatch(
      /skip phase/i,
    );
  });

  it("rejects negative upvotes on QA item and empty evidence/issues on issue summary", () => {
    const { qaItem, issueSummary } = buildFixture();

    expect(validateQaItem({ ...qaItem, upvotes: -1 })).toMatch(/non-negative/i);
    expect(validateIssueSummary({ ...issueSummary, evidence: [] })).toMatch(/evidence/i);
    expect(validateIssueSummary({ ...issueSummary, issues: [] })).toMatch(/issue/i);
  });

  it("exposes frontend sync, stage action, perf telemetry, and QA helpers", () => {
    const { participants, snapshot, qaItem } = buildFixture();
    const frame = snapshot.frame;
    if (!frame) throw new Error("expected snapshot.frame");
    const msgType: WsMessageType = WS_MESSAGE_TYPES[0];
    const wsMsg: WsMessage<QaBoardItem> = {
      type: msgType,
      session_id: "sess-1",
      schema_version: PROTOCOL_SCHEMA_VERSION,
      payload: qaItem,
      timestamp: "2026-12-21T09:00:00Z",
    };
    expect(wsMsg.type).toBe("snapshot");

    const preset: ForumPreset = {
      id: "preset-1",
      title: "Demo",
      topic: "Demo Topic",
      description: "Desc",
      tension_axes: ["A vs B"],
      core_questions: ["Q1"],
      participants,
      default_frame: frame,
      seed_qa_items: [qaItem],
    };
    expect(preset.seed_qa_items).toHaveLength(1);

    const action: CharacterActionState = CHARACTER_ACTION_STATES[0];
    const tier: PerfQualityTier = "full";
    const perf: PerfTelemetry = {
      fps: 120,
      p50Ms: 6.5,
      p95Ms: 8.1,
      droppedFrames: 0,
      qualityTier: tier,
    };
    const selection: StageCharacterSelection = {
      participant: participants[0],
      x: 100,
      y: 120,
      actionState: action,
    };
    expect(perf.qualityTier).toBe("full");
    expect(selection.actionState).toBe("speaking");

    const other: QaBoardItem = {
      ...qaItem,
      id: "qa-2",
      upvotes: qaItem.upvotes + 10,
      contributions: [
        ...(qaItem.contributions ?? []),
        {
          id: "c-extra",
          author_id: "aud-9",
          kind: "heuristic",
          body: "Extra heuristic",
        },
      ],
    };
    const ranked = prioritizeQaBoard([qaItem, other]);
    expect(ranked[0].id).toBe("qa-2");

    const merged = mergeQaItemsLocal(qaItem, other);
    expect(merged.upvotes).toBe(qaItem.upvotes + other.upvotes);
    expect(merged.merged_from).toContain("qa-2");
    expect(merged.contributions?.some((c) => c.id === "c-extra")).toBe(true);
  });
});
