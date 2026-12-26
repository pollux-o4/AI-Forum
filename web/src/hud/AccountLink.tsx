import type { Account } from "../protocol/account";
import { loginHref } from "../screens";
import { Avatar } from "../ui/Avatar";

/** 계정으로 가는 한 길. 로그인했으면 얼굴을, 아니면 할 일을 보여 준다. */
export function AccountLink({ account }: { account: Account | null }) {
  // 어느 상태든 너비가 같아, 계정을 알게 되어도 옆의 단추가 밀리지 않는다.
  if (!account) return <span className="w-[4.75rem] shrink-0" />;
  if (account.pc) return null; // 내 PC에서는 누가 열어도 주인이다.
  if (account.kept) {
    return (
      <a
        href={loginHref()}
        aria-label="내 계정"
        title={account.email}
        className="btn btn-plain w-[4.75rem] justify-end px-1"
      >
        <Avatar name={account.email || "나"} />
      </a>
    );
  }
  return (
    <a href={loginHref()} className="btn w-[4.75rem] px-0">
      {account.sign_in.length > 0 ? "로그인" : "계정"}
    </a>
  );
}
