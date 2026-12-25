import { forumHref, LOBBY } from "./screens";

export function parseSessionIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/session\/([^/]+)\/?$/);
  if (!match) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function updateUrlSession(
  sessionId: string | null,
  mode: "replace" | "push" = "replace",
): void {
  if (typeof window === "undefined") {
    return;
  }
  const targetPath = sessionId ? forumHref(sessionId) : LOBBY;
  if (window.location.pathname === targetPath) {
    return;
  }
  if (mode === "push") {
    window.history.pushState(null, "", targetPath);
  } else {
    window.history.replaceState(null, "", targetPath);
  }
}

export function saveMarkdown(sessionId: string, markdown: string): void {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `ai-forum-${sessionId}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** 사용자의 AI 앱이 연결할 주소. */
export const mcpAddress = (): string => `${window.location.origin}/mcp`;
