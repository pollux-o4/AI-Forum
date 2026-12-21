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
}

interface SubmitQaItemRequest {
  issue_id?: string;
  kind: QuestionKind;
  prompt: string;
}

interface AddQaContributionRequest {
  author_id?: string;
  kind: ContributionKind;
  body: string;
}

interface UpvoteQaItemRequest {
  voter_id?: string;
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

async function readErrorMessage(response: Response): Promise<string> {
  const fallback = `Request failed with status ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = (await response.json()) as ErrorPayload;
      if (typeof data?.error === "string" && data.error.trim().length > 0) {
        return data.error;
      }
    } else {
      const text = (await response.text()).trim();
      if (text.length > 0) {
        return text;
      }
    }
  } catch {
    // Fall back to HTTP status message when response body cannot be parsed.
  }
  return fallback;
}

export function createForumClient(options: ForumClientOptions = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    if (init?.body !== undefined && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const response = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers,
    });
    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }
    return (await response.json()) as T;
  }

  async function requestText(path: string, init?: RequestInit): Promise<string> {
    const response = await fetchImpl(`${baseUrl}${path}`, init);
    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }
    return response.text();
  }

  return {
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
