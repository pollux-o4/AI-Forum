import type { SignInMethod } from "../protocol/account";

interface Look {
  label: string;
  look: string;
  /** 색과 모양. */
  mark: readonly (readonly [fill: string, path: string])[];
}

// 두 회사가 정한 단추 색·표시·이름을 따른다.
const METHODS: Record<SignInMethod, Look> = {
  kakao: {
    label: "카카오로 계속하기",
    look: "bg-[#fee500] text-black",
    mark: [
      [
        "#000",
        "M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 5.9l-.8 3.1c-.1.3.2.5.5.3l3.6-2.4 1.5.1c5 0 9-3.1 9-7s-4-7-9-7z",
      ],
    ],
  },
  google: {
    label: "Google로 계속하기",
    look: "bg-white text-black",
    mark: [
      [
        "#4285f4",
        "M21 12.2c0-.7-.1-1.3-.2-1.9H12v3.7h5a4.3 4.3 0 0 1-1.9 2.8v2.4h3.1c1.8-1.7 2.8-4.1 2.8-7z",
      ],
      [
        "#34a853",
        "M12 21c2.5 0 4.6-.8 6.2-2.3l-3.1-2.4a5.6 5.6 0 0 1-8.4-3H3.6v2.5A9 9 0 0 0 12 21z",
      ],
      ["#fbbc05", "M6.7 13.3a5.4 5.4 0 0 1 0-3.5V7.3H3.6a9 9 0 0 0 0 8.1z"],
      [
        "#ea4335",
        "M12 6.6c1.4 0 2.6.5 3.6 1.4l2.7-2.7A9 9 0 0 0 3.6 7.3l3.1 2.5A5.4 5.4 0 0 1 12 6.6z",
      ],
    ],
  },
};

export function SignInButtons({
  methods,
  back,
}: {
  methods: readonly SignInMethod[];
  back: string;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {methods.map((method) => (
        <li key={method}>
          <a
            href={`/api/auth/start?method=${method}&back=${encodeURIComponent(back)}`}
            className={`btn relative min-h-12 w-full text-base ${METHODS[method].look}`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width={20}
              height={20}
              className="absolute left-5"
            >
              {METHODS[method].mark.map(([fill, path]) => (
                <path key={fill} fill={fill} d={path} />
              ))}
            </svg>
            {METHODS[method].label}
          </a>
        </li>
      ))}
    </ul>
  );
}
