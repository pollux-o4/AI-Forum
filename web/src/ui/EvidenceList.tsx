/** 근거 하나. 주소면 어디로 가는지 보이는 링크로 만든다. */
function Evidence({ text }: { text: string }) {
  if (!/^https?:\/\//.test(text)) return <span className="text-muted">{text}</span>;
  return (
    <a
      href={text}
      target="_blank"
      rel="noreferrer"
      className="text-info underline underline-offset-4"
    >
      {URL.canParse(text) ? new URL(text).hostname : text}
    </a>
  );
}

export function EvidenceList({ items }: { items?: readonly string[] }) {
  if (!items?.length) return null;
  return (
    <ul aria-label="근거" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {items.map((item) => (
        <li key={item} className="min-w-0 break-words">
          <Evidence text={item} />
        </li>
      ))}
    </ul>
  );
}
