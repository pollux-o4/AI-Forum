import { VENUE_ART } from "../hud/venueArt";
import type { Account } from "../protocol/account";
import { Fold } from "../ui/Fold";
import { AccountKey } from "./AccountKey";
import { SignInButtons } from "./SignInButtons";

interface LoginCardProps {
  /** 아직 모르면 null. */
  account: Account | null;
  back: string;
  busy: boolean;
  onMakeKey: () => Promise<string | null>;
  onRestore: (key: string) => Promise<boolean>;
  onSignOut: () => void;
  onDelete: () => void;
}

function SignedIn({ account, back, busy, onSignOut }: LoginCardProps & { account: Account }) {
  return (
    <>
      <h1 className="login-title">로그인 상태예요</h1>
      <p className="text-base leading-relaxed text-muted">
        {account.email ? <b className="font-semibold text-label">{account.email}</b> : "이 계정"}에
        포럼과 방을 저장하고 있어요. 다른 기기에서도 같은 방법으로 로그인하면 계속 이용할 수 있어요.
      </p>
      <a href={back} className="btn btn-primary min-h-12 text-base">
        계속하기
      </a>
      <button type="button" disabled={busy} onClick={onSignOut} className="btn min-h-12 text-base">
        이 기기에서 로그아웃
      </button>
    </>
  );
}

function SignIn({
  account,
  back,
  busy,
  onMakeKey,
  onRestore,
}: LoginCardProps & { account: Account }) {
  const keys = <AccountKey busy={busy} onMakeKey={onMakeKey} onRestore={onRestore} />;
  const methods = account.sign_in;
  return (
    <>
      <h1 className="login-title">모든 기기에서 계속 이용하세요</h1>
      <p className="text-base leading-relaxed text-muted">
        {methods.length > 0
          ? "현재 포럼과 방이 그대로 유지돼요. 기존 계정이 있으면 함께 통합돼요."
          : "다른 기기에서 복구 코드를 입력하면 포럼과 방을 계속 이용할 수 있어요."}
      </p>
      {methods.length > 0 ? <SignInButtons methods={methods} back={back} /> : keys}
      <a href={back} className="btn btn-plain min-h-12 text-base">
        로그인하지 않고 계속하기
      </a>
      {methods.length > 0 ? (
        <>
          <p className="hint">
            이메일과 계정 식별 번호만 수집해요. 로그인하지 않아도 모든 무료 기능을 이용할 수 있어요.
          </p>
          <Fold title="복구 코드로 로그인">{keys}</Fold>
        </>
      ) : null}
    </>
  );
}

/** 로그인에 관한 모든 것. 들어온 사람의 상태에 맞는 한 가지를 권한다. */
export function LoginCard(props: LoginCardProps) {
  const { account } = props;
  return (
    <div className="grid overflow-hidden rounded-[2rem] bg-raised lg:min-h-[34rem] lg:grid-cols-2">
      <img
        src={VENUE_ART.twilight_studio}
        alt=""
        width={480}
        height={270}
        className="login-art h-40 w-full object-cover sm:h-56 lg:h-full"
      />
      <div className="flex min-h-[26rem] flex-col justify-center gap-4 p-6 sm:p-10">
        {account?.kept ? (
          <SignedIn {...props} account={account} />
        ) : account ? (
          <SignIn {...props} account={account} />
        ) : null}
        {account ? (
          <button
            type="button"
            onClick={props.onDelete}
            className="btn btn-plain self-center text-sm text-muted"
          >
            계정 삭제
          </button>
        ) : null}
      </div>
    </div>
  );
}
