/** 조용한 한 줄. 이 기기에만 있는 방을 잃지 않게 알려 준다. */
export function KeepLine({ href }: { href: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-fill py-1 pr-1 pl-4 text-[0.8125rem] text-muted">
      이 방은 현재 기기에만 저장돼요.
      <a href={href} className="btn btn-plain text-label">
        계정에 저장
      </a>
    </div>
  );
}
