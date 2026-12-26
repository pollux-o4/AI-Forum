const relative = new Intl.RelativeTimeFormat("ko-KR", { numeric: "auto" });

/** "오후 6:35" */
export const clockTime = (at: string): string =>
  new Date(at).toLocaleTimeString("ko-KR", { timeStyle: "short" });

/** 곧 올 시각. 오전인지 오후인지는 지금과 가까워 말하지 않아도 안다. "6:35" */
export const nearTime = (at: number): string =>
  new Date(at).toLocaleTimeString("en-US", { timeStyle: "short" }).replace(/\s?[AP]M$/, "");

/** 지난 시간을 시계처럼. "0:32", "12:05" */
export function describeElapsed(since: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function describeSince(at: string, now: number): string {
  const minutes = Math.round((Date.parse(at) - now) / 60_000);
  if (minutes > -1) return "방금";
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -1440) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / 1440), "day");
}
