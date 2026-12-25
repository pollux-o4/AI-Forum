// 주소와 화면의 단일 원본. 앱, HTML의 미리 받기(vite.config.ts), 화면 사이의 링크가 함께 쓴다.
export const SCREENS = [
  { path: "/session", name: "App", boot: "/api/boot" },
  { path: "/room", name: "RoomApp", boot: "/api/rooms/boot" },
  { path: "/login", name: "LoginApp", boot: "/api/account" },
  { path: "/", name: "LobbyApp", boot: "/api/home" },
] as const;

export type ScreenName = (typeof SCREENS)[number]["name"];

/** 모르는 주소는 로비가 받는다. */
export const screenAt = (pathname: string) =>
  SCREENS.find(
    ({ path }) => path === "/" || pathname === path || pathname.startsWith(`${path}/`),
  ) ?? SCREENS[SCREENS.length - 1];

/** 새로 만들러 왔다는 표시. 로비는 적을 곳에, 방은 만들기 창에 데려간다. */
export const NEW = "#new";

/** 계정 삭제 창을 바로 연다. 약관과 방침이 `/login#delete`를 안내한다. */
export const DELETE_ACCOUNT = "#delete";

/** 사람이 답하는 곳. */
export const SUPPORT_EMAIL = "oneulman@p-oneul.com";

export const LOBBY = "/";
export const forumHref = (id: string) => `/session/${encodeURIComponent(id)}`;
export const roomHref = (id?: string) => (id ? `/room/${encodeURIComponent(id)}` : "/room");
/** 로그인을 마치면 지금 있는 곳으로 돌아온다. */
export const loginHref = (back = window.location.pathname) =>
  `/login?back=${encodeURIComponent(back)}`;

/** 로그인을 마치고 돌아갈 곳. 다른 사이트로 보내는 주소는 받지 않는다. 브라우저가 푸는 대로 풀어서 본다. */
export function backFrom(search: string): string {
  const back = new URLSearchParams(search).get("back") ?? LOBBY;
  const here = "https://here.invalid";
  return back.startsWith("/") && URL.canParse(back, here) && new URL(back, here).origin === here
    ? back
    : LOBBY;
}
