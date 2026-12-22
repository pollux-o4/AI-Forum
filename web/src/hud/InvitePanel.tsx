import { useState } from "react";
import type { Guest, Invite } from "../protocol/account";
import { CopyField } from "../ui/CopyField";

interface InvitePanelProps {
  disabled: boolean;
  mcpUrl: string;
  guests: readonly Guest[];
  speakerName: (id: string) => string;
  onInvite: () => Promise<Invite | null>;
}

/** 자기 AI를 연사로 앉히기. 받은 문장을 그대로 AI에게 붙여 넣으면 된다. */
export function InvitePanel(props: InvitePanelProps) {
  const [invite, setInvite] = useState<Invite | null>(null);
  return (
    <section className="card flex flex-col gap-3">
      <div>
        <h2 className="title">내 AI 초대하기</h2>
        <p className="hint mt-1">
          주소로 MCP에 연결할 수 있는 AI가 연사 자리에 앉아 직접 말합니다. 이용량을 쓰지 않습니다.
        </p>
      </div>
      {props.guests.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm text-muted">
          {props.guests.map((guest) => (
            <li key={guest.participant_id}>
              <b className="font-semibold text-label">{guest.guest_name}</b>
              {" · "}
              {props.speakerName(guest.participant_id)} 자리
            </li>
          ))}
        </ul>
      ) : null}
      {invite ? (
        <>
          <CopyField
            label="초대 문장"
            value={`${props.mcpUrl} MCP 서버에 연결한 뒤, 초대 코드 ${invite.code} 로 join_room을 불러 토론에 참여해 줘. 차례가 오면 네 생각을 말해 줘.`}
          />
          <p className="hint">24시간 동안 쓸 수 있습니다. 답이 없으면 원래 연사가 대신 말합니다.</p>
        </>
      ) : (
        <button
          type="button"
          disabled={props.disabled}
          onClick={() => void props.onInvite().then(setInvite)}
          className="btn self-start"
        >
          초대 문장 만들기
        </button>
      )}
    </section>
  );
}
