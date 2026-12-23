import type { SignInMethod } from "../protocol/account";

const METHODS: Record<SignInMethod, { label: string; look: string }> = {
  // 두 회사가 정한 단추 색과 이름을 따른다.
  kakao: { label: "카카오로 계속하기", look: "bg-[#fee500] text-black" },
  google: { label: "Google로 계속하기", look: "bg-white text-black" },
};

/** 로그인은 필수가 아니다. 이 기기에만 있는 것을 잃지 않으려는 사람에게만 필요하다. */
export function KeepAccount({ methods, back }: { methods: readonly SignInMethod[]; back: string }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {methods.map((method) => (
        <li key={method} className="max-sm:flex-1">
          <a
            href={`/api/auth/start?method=${method}&back=${encodeURIComponent(back)}`}
            className={`btn w-full ${METHODS[method].look}`}
          >
            {METHODS[method].label}
          </a>
        </li>
      ))}
    </ul>
  );
}
