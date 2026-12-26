import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { Icon } from "../ui/Icon";

interface DialogProps {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  onClose: () => void;
}

/** 사라지는 전환(motion.css의 dialog)이 끝날 때까지 화면에 남겨 두는 시간. */
const EXIT_MS = 320;

/** 브라우저 기본 dialog. 초점 가두기와 Esc 닫기를 브라우저가 맡는다. */
export function Dialog({ title, eyebrow, actions, children, onClose }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const exit = useRef(0);
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    // 닫기 단추가 먼저 잡히면 고르라는 듯 테두리가 켜진다. 창에서 시작하면 제목부터 읽는다.
    if (!node?.querySelector("[autofocus]")) node?.focus();
    return () => {
      window.clearTimeout(exit.current);
      node?.close();
    };
  }, []);

  // 한 창에서 단계가 넘어가면 누른 단추가 사라진다. 초점을 잃지 않고 새 제목부터 읽게 한다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 제목이 곧 단계다.
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
  }, [title]);

  const dismiss = useCallback(() => {
    ref.current?.close();
    window.clearTimeout(exit.current);
    exit.current = window.setTimeout(onClose, EXIT_MS);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="scroll-area bg-raised outline-none text-label shadow-2xl"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-raised px-5 pt-5 pb-3 sm:px-7 sm:pt-6">
        <div className="min-w-0">
          {eyebrow ? <p className="text-sm font-medium text-accent">{eyebrow}</p> : null}
          <h2 className="text-xl leading-snug font-bold tracking-[-0.02em] sm:text-2xl">{title}</h2>
        </div>
        <button type="button" onClick={dismiss} aria-label="닫기" className="btn btn-icon">
          <Icon name="close" />
        </button>
      </header>
      <div className="px-5 pt-2 pb-6 sm:px-7">{children}</div>
      {actions ? (
        <footer className="sticky bottom-0 z-10 flex justify-end gap-2 bg-raised px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-7">
          {actions}
        </footer>
      ) : null}
    </dialog>
  );
}
