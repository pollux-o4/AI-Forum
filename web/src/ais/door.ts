/** AI가 들어오는 문. */
export interface AiDoor {
  origin: string;
  /** 내 기기에서만 열린다. 클라우드에서 도는 AI는 찾아올 수 없다. */
  onlyMine: boolean;
}

/** 토론 무대에 사용자의 AI 앱이 연결할 주소. */
export const mcpAddress = (): string => `${window.location.origin}/mcp`;

const isLocalOrigin = (origin: string): boolean =>
  /^https?:\/\/(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(origin);

/** 따로 열어 둔 주소가 있으면 그 주소를 준다. 없으면 지금 화면의 주소다. */
export const findDoor = (own: { pc: unknown; ai_origin?: string } | null): AiDoor =>
  own?.ai_origin
    ? { origin: own.ai_origin, onlyMine: false }
    : {
        origin: window.location.origin,
        onlyMine: !!own?.pc || isLocalOrigin(window.location.origin),
      };
