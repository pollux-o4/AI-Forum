import { type FormEvent, useId, useState } from "react";
import { Dialog } from "../hud/Dialog";

interface RoomSettingsProps {
  /** 없으면 새 방을 만드는 창이다. */
  room?: { title: string; auto: boolean };
  busy: boolean;
  onSave: (title: string, auto: boolean) => Promise<boolean>;
  onClose: () => void;
}

/** 방 이름과, 추천이 나왔을 때 물어볼지. */
export function RoomSettings({ room, busy, onSave, onClose }: RoomSettingsProps) {
  const id = useId();
  const [title, setTitle] = useState(room?.title ?? "");
  const [auto, setAuto] = useState(room?.auto ?? false);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && (await onSave(title.trim(), auto))) onClose();
  };
  return (
    <Dialog
      title={room ? "방 설정" : "새 방 만들기"}
      onClose={onClose}
      actions={
        <button
          type="submit"
          form={id}
          disabled={busy || !title.trim()}
          className="btn btn-primary max-sm:w-full"
        >
          {room ? "저장" : "만들기"}
        </button>
      }
    >
      <form id={id} onSubmit={save} className="flex flex-col gap-5">
        <label className="flex flex-col gap-2 text-sm font-medium">
          방 이름
          <input
            value={title}
            maxLength={40}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="예: 여름 여행"
            className="field"
          />
        </label>
        {room ? (
          <div className="flex items-center justify-between gap-4">
            <span>
              <span id={`${id}-auto`} className="font-medium">
                추천안 자동 진행
              </span>
              <span className="hint block">
                사용하면 추천안이 정해졌을 때 확인 없이 업무를 배정해요. 결제나 발송은 각 AI 앱에서
                별도로 확인해요.
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={auto}
              aria-labelledby={`${id}-auto`}
              onClick={() => setAuto(!auto)}
              className="switch"
            />
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
