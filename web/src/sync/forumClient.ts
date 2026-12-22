import type { Account, Analysis, Guest, Invite, PlanId } from "../protocol/account";
import type {
  ContributionKind,
  ControlMode,
  DiscussionFrame,
  ForumBlueprint,
  ForumPreset,
  ForumSession,
  Intervention,
  Participant,
  QaBoardItem,
  QuestionKind,
  SessionSnapshot,
  VenueTheme,
} from "../protocol/forum";

interface CreateSessionRequest {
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

interface ForumClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

interface ErrorPayload {
  error?: string;
  code?: string;
}

/** 서버가 거절한 요청. code로 이유를 구분한다. */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

function normalizeBaseUrl(baseUrl?: string): string {
  if (!baseUrl) {
    return "";
  }
  return baseUrl.replace(/\/+$/, "");
}

function encodeId(id: string): string {
  return encodeURIComponent(id);
}

async function readError(response: Response): Promise<RequestError> {
  const fallback = `Request failed with status ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = (await response.json()) as ErrorPayload;
      if (typeof data?.error === "string" && data.error.trim().length > 0) {
        return new RequestError(data.error, data.code);
      }
    } else {
      const text = (await response.text()).trim();
      if (text.length > 0) {
        return new RequestError(text);
      }
    }
  } catch {
    // Fall back to HTTP status message when response body cannot be parsed.
  }
  return new RequestError(fallback);
}

const ACCOUNT = "/api/account";

export function createForumClient(options: ForumClientOptions = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    if (init?.body !== undefined && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const send = () => fetchImpl(`${baseUrl}${path}`, { ...init, headers });
    let response = await send();
    if (response.status === 401 && path !== ACCOUNT) {
      // 첫 방문에는 계정을 여는 요청이 끝난 뒤 한 번만 다시 보낸다.
      await getAccount();
      response = await send();
    }
    if (!response.ok) throw await readError(response);
    return (await response.json()) as T;
  }

  /** 동시에 여러 번 불러도 계정은 하나만 열린다. */
  let opening: Promise<Account> | null = null;
  function getAccount(): Promise<Account> {
    opening ??= requestJson<Account>(ACCOUNT).finally(() => {
      opening = null;
    });
    return opening;
  }
  const post = <T>(path: string, body: unknown = {}) =>
    requestJson<T>(path, { method: "POST", body: JSON.stringify(body) });

  async function requestText(path: string, init?: RequestInit): Promise<string> {
    const response = await fetchImpl(`${baseUrl}${path}`, init);
    if (!response.ok) {
      throw await readError(response);
    }
    return response.text();
  }

  return {
    getAccount,
    createAccountKey: () => post<{ key: string }>(`${ACCOUNT}/keys`),
    restoreAccount: (key: string) => post<Account>(`${ACCOUNT}/restore`, { key }),
    checkout: (plan: PlanId) => post<{ url: string }>(`${ACCOUNT}/checkout`, { plan }),
    openPortal: () => post<{ url: string }>(`${ACCOUNT}/portal`),
    listAnalyses: () => requestJson<Analysis[]>("/api/analyses"),
    createAnalysis: (topic: string) => post<Analysis>("/api/analyses", { topic }),
    inviteGuest: (sessionId: string) => post<Invite>(`/api/sessions/${encodeId(sessionId)}/invite`),
    listGuests: (sessionId: string) =>
      requestJson<Guest[]>(`/api/sessions/${encodeId(sessionId)}/guests`),

    listPresets(): Promise<ForumPreset[]> {
      return requestJson<ForumPreset[]>("/api/presets");
    },

    listSessions(): Promise<ForumSession[]> {
      return requestJson<ForumSession[]>("/api/sessions");
    },

    createSession(input: CreateSessionRequest): Promise<SessionSnapshot> {
      return requestJson<SessionSnapshot>("/api/sessions", {
        method: "POST",
        body: JSON.stringify(input),
      });
    },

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
