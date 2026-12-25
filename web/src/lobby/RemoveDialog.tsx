import { Dialog } from "../hud/Dialog";
import { KIND_LABELS, type Space, type SpaceKind } from "../protocol/home";

const LOSSES: Record<SpaceKind, string> = {
  forum: "발언, 질문, 토론 결과가 모두 삭제돼요.",
  room: "요청과 보고가 모두 삭제되고, AI 연결도 해제돼요.",
  analysis: "비교 결과가 삭제돼요.",
};

interface RemoveDialogProps {
  space: Space;
  busy: boolean;
  onRemove: () => void;
  onClose: () => void;
}

/** 되돌릴 수 없는 일이라, 무엇을 잃는지 말하고 한 번 묻는다. */
export function RemoveDialog({ space, busy, onRemove, onClose }: RemoveDialogProps) {
  return (
    <Dialog
      title={`${KIND_LABELS[space.kind]} 삭제`}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose} className="btn max-sm:flex-1">
            취소
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onRemove}
            className="btn btn-danger max-sm:flex-1"
          >
            삭제
          </button>
        </>
      }
    >
      <p className="text-[0.9375rem] leading-relaxed text-muted">
        <b className="wrap-anywhere block pb-1 text-base font-semibold text-label">{space.title}</b>
        {LOSSES[space.kind]} 복구할 수 없어요.
      </p>
    </Dialog>
  );
}
