import { Icon } from "../ui/Icon";

/** 화면 위에 잠깐 떠서, 아래 내용을 밀지 않는 알림. */
export function Notice({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div
      role="alert"
      className="material animate-rise fixed inset-x-3 top-3 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-3xl py-2 pr-2 pl-5 text-[0.9375rem]"
    >
      {message}
      <button
        type="button"
        onClick={onClose}
        aria-label="알림 닫기"
        className="btn btn-plain btn-icon"
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
