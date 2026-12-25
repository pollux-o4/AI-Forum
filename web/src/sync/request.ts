import type { Account } from "../protocol/account";

export interface ClientOptions {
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

export function encodeId(id: string): string {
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

export const ACCOUNT = "/api/account";

/** 서버에 묻는 한 길. 포럼과 방이 같은 계정, 같은 오류 형식을 쓴다. */
export function createRequester(options: ClientOptions = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    if (init?.body !== undefined && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const ask = () => fetchImpl(`${baseUrl}${path}`, { ...init, headers });
    let response = await ask();
    if (response.status === 401 && path !== ACCOUNT) {
      // 첫 방문에는 계정을 여는 요청이 끝난 뒤 한 번만 다시 보낸다.
      await getAccount();
      response = await ask();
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

  const send = <T>(method: string, path: string, body?: unknown) =>
    requestJson<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  async function requestText(path: string, init?: RequestInit): Promise<string> {
    const response = await fetchImpl(`${baseUrl}${path}`, init);
    if (!response.ok) {
      throw await readError(response);
    }
    return response.text();
  }

  return { getAccount, requestJson, requestText, post, send };
}

export type Requester = ReturnType<typeof createRequester>;
