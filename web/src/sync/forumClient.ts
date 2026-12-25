import type { Account, Guest, Invite } from "../protocol/account";
import type {
  ContributionKind,
  ControlMode,
  DiscussionFrame,
  ForumBlueprint,
  Intervention,
  Participant,
  QaBoardItem,
  QuestionKind,
  SessionSnapshot,
  VenueTheme,
} from "../protocol/forum";
import type { ForumSpace } from "../protocol/home";
import { accountCalls } from "./accountClient";
import { type ClientOptions, createRequester, encodeId } from "./request";

export interface CreateSessionRequest {
  preset_id?: string;
  topic?: string;
  blueprint?: ForumBlueprint;
  participants?: Participant[];
  frame?: DiscussionFrame;
  control_mode?: ControlMode;
  venue_theme?: VenueTheme;
  /** hosted면 서비스의 AI가, 아니면 예시 대본이 말한다. */
  engine?: "hosted" | "demo";
}

interface SubmitQaItemRequest {
  issue_id?: string;
  kind: QuestionKind;
  prompt: string;
}

interface AddQaContributionRequest {
  kind: ContributionKind;
  body: string;
}

interface UpvoteQaItemRequest {
  delta: number;
}

type SendInterventionRequest = Partial<Intervention> & {
  kind: Intervention["kind"];
};

export interface BootPayload {
  account: Account;
  sessions: ForumSpace[];
  snapshot: SessionSnapshot | null;
}

export function createForumClient(options: ClientOptions = {}) {
  const requester = createRequester(options);
  const { requestJson, requestText, post } = requester;

  return {
    ...accountCalls(requester),
    getBoot(sessionId?: string | null): Promise<BootPayload> {
      const query = sessionId ? `?session=${encodeId(sessionId)}` : "";
      return requestJson<BootPayload>(`/api/boot${query}`);
    },
    inviteGuest: (sessionId: string) => post<Invite>(`/api/sessions/${encodeId(sessionId)}/invite`),
    listGuests: (sessionId: string) =>
      requestJson<Guest[]>(`/api/sessions/${encodeId(sessionId)}/guests`),

    getSnapshot(sessionId: string): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>(`/api/sessions/${encodeId(sessionId)}/snapshot`);
    },

    startSession(sessionId: string): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>(`/api/sessions/${encodeId(sessionId)}/start`, {
        method: "POST",
      });
    },

    stepSession(sessionId: string): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>(`/api/sessions/${encodeId(sessionId)}/step`, {
        method: "POST",
      });
    },

    setControlMode(sessionId: string, controlMode: ControlMode): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>(`/api/sessions/${encodeId(sessionId)}/mode`, {
        method: "POST",
        body: JSON.stringify({ control_mode: controlMode }),
      });
    },

    sendIntervention(
      sessionId: string,
      intervention: SendInterventionRequest,
    ): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>(`/api/sessions/${encodeId(sessionId)}/intervene`, {
        method: "POST",
        body: JSON.stringify(intervention),
      });
    },

    submitQaItem(sessionId: string, input: SubmitQaItemRequest): Promise<QaBoardItem> {
      return requestJson<QaBoardItem>(`/api/sessions/${encodeId(sessionId)}/qa`, {
        method: "POST",
        body: JSON.stringify(input),
      });
    },

    addQaContribution(
      sessionId: string,
      qaId: string,
      input: AddQaContributionRequest,
    ): Promise<QaBoardItem> {
      return requestJson<QaBoardItem>(
        `/api/sessions/${encodeId(sessionId)}/qa/${encodeId(qaId)}/contributions`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      );
    },

    upvoteQaItem(
      sessionId: string,
      qaId: string,
      input: UpvoteQaItemRequest,
    ): Promise<QaBoardItem> {
      return requestJson<QaBoardItem>(
        `/api/sessions/${encodeId(sessionId)}/qa/${encodeId(qaId)}/upvote`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      );
    },

    mergeQaItems(sessionId: string, targetQaId: string, sourceQaId: string): Promise<QaBoardItem> {
      return requestJson<QaBoardItem>(
        `/api/sessions/${encodeId(sessionId)}/qa/${encodeId(targetQaId)}/merge`,
        {
          method: "POST",
          body: JSON.stringify({ source_qa_id: sourceQaId }),
        },
      );
    },

    deferQaItem(sessionId: string, qaId: string): Promise<QaBoardItem> {
      return requestJson<QaBoardItem>(
        `/api/sessions/${encodeId(sessionId)}/qa/${encodeId(qaId)}/defer`,
        {
          method: "POST",
        },
      );
    },

    answerQaItem(sessionId: string, qaId: string, speakerId?: string): Promise<QaBoardItem> {
      return requestJson<QaBoardItem>(
        `/api/sessions/${encodeId(sessionId)}/qa/${encodeId(qaId)}/answer`,
        {
          method: "POST",
          body: JSON.stringify(speakerId ? { speaker_id: speakerId } : {}),
        },
      );
    },

    getProceedingsMarkdown(sessionId: string): Promise<string> {
      return requestText(`/api/sessions/${encodeId(sessionId)}/proceedings?format=markdown`);
    },

    createSpinOff(sessionId: string, topic?: string): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>(`/api/sessions/${encodeId(sessionId)}/spinoff`, {
        method: "POST",
        body: JSON.stringify(topic ? { topic } : {}),
      });
    },
  };
}
