/** 무대의 연사를 끌 수 있다는 한 번뿐인 안내. */
export function StageHint({ onClose }: { onClose: () => void }) {
  return (
    <div className="animate-rise flex shrink-0 items-center justify-between gap-3 rounded-3xl bg-fill py-2 pr-2 pl-5 text-sm leading-relaxed text-muted">
      <span>
        연사를 끌어서 이동해 보세요. <b className="font-semibold text-label">발언대</b>에 놓으면
        발언권을 부여하고, <b className="font-semibold text-label">다른 연사</b>에게 놓으면 반론을
        요청해요.
      </span>
      <button type="button" onClick={onClose} className="btn">
        확인
      </button>
    </div>
  );
}
