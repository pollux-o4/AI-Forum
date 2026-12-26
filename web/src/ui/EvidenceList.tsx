/** 어디로 가는지 알 만큼만 남긴다. 같은 곳이 여럿이면 번호로 가른다. */
function sites(items: readonly string[]): { item: string; host: string | null }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    if (!/^https?:\/\//.test(item)) return { item, host: null };
    const name = URL.canParse(item) ? new URL(item).hostname.replace(/^www\./, "") : item;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return { item, host: count > 1 ? `${name} (${count})` : name };
  });
}

/** 말의 근거. 확인하고 싶을 때 찾으면 되므로 본문보다 조용하다. */
export function EvidenceList({ items }: { items?: readonly string[] }) {
  if (!items?.length) return null;
  return (
    <ul aria-label="근거" className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem]">
      {sites(items).map(({ item, host }) => (
        <li key={item} className="min-w-0 break-words text-muted">
          {host ? (
            <a
              href={item}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-line underline-offset-4 hover:text-label"
            >
              {host}
            </a>
          ) : (
            item
          )}
        </li>
      ))}
    </ul>
  );
}
