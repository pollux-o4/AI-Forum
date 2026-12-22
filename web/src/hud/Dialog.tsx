import { type ReactNode, useEffect, useRef } from "react";

interface DialogProps {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  onClose: () => void;
}

/** 브라우저 기본 dialog. 초점 가두기와 Esc 닫기를 브라우저가 맡는다. */
export function Dialog({ title, eyebrow, actions, children, onClose }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="animate-rise rounded-2xl border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4 py-3">
        <div className="min-w-0">
          {eyebrow ? <p className="text-xs font-medium text-amber-300">{eyebrow}</p> : null}
          <h2 className="text-base font-semibold text-white">{title}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="닫기" className="btn btn-icon">
          ✕
        </button>
      </header>
      <div className="p-4">{children}</div>
      {actions ? (
        <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-800 bg-slate-950 px-4 py-3">
          {actions}
        </footer>
      ) : null}
    </dialog>
  );
}
