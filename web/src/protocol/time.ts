const relative = new Intl.RelativeTimeFormat("ko-KR", { numeric: "auto" });

/** "오후 6:35" */
export const clockTime = (at: string): string =>
  new Date(at).toLocaleTimeString("ko-KR", { timeStyle: "short" });

export function describeSince(at: string, now: number): string {
  const minutes = Math.round((Date.parse(at) - now) / 60_000);
  if (minutes > -1) return "방금";
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -1440) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / 1440), "day");
}
