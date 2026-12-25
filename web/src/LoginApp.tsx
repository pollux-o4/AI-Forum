import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Notice } from "./hud/Notice";
import { LoginCard } from "./lobby/LoginCard";
import { takePreloaded } from "./preloaded";
import type { Account } from "./protocol/account";
import { backFrom, DELETE_ACCOUNT, LOBBY } from "./screens";
import type { AccountClient } from "./sync/accountClient";
import { createHomeClient } from "./sync/homeClient";
import { AppBar } from "./ui/AppBar";
import { useAccount } from "./useAccount";
import { useNotice } from "./useNotice";
import { useTitle } from "./useTitle";

const DeleteAccountDialog = lazy(() =>
  import("./lobby/DeleteAccountDialog").then((m) => ({ default: m.DeleteAccountDialog })),
);

export interface LoginConnection {
  client: AccountClient;
  boot: Promise<Account | null>;
  /** 마치고 돌아갈 곳. */
  back: string;
  go: (href: string) => void;
}

const connectToAccount = (): LoginConnection => ({
  client: createHomeClient(),
  boot: takePreloaded<Account>(),
  back: backFrom(window.location.search),
  go: (href) => window.location.assign(href),
});

/** connect는 화면이 사는 동안 바뀌지 않는 함수여야 한다. */
export function LoginApp({ connect = connectToAccount }: { connect?: () => LoginConnection }) {
  const { client, boot, back, go } = useMemo(connect, [connect]);
  const { notice, setNotice, report } = useNotice();
  const { account, working, applyAccount, refresh, attempt, manage } = useAccount(client, report);

  const [deleting, setDeleting] = useState(window.location.hash === DELETE_ACCOUNT);

  useTitle("로그인");
  useEffect(() => {
    void boot.then((first) => (first ? applyAccount(first) : refresh()));
  }, [applyAccount, boot, refresh]);

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar width="max-w-6xl" />
      {notice ? <Notice message={notice} onClose={() => setNotice(null)} /> : null}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 pb-10 sm:px-6">
        <LoginCard
          account={account}
          back={back}
          busy={working}
          onMakeKey={() => attempt(async () => (await client.createAccountKey()).key)}
          onRestore={async (key) => {
            const opened = await attempt(() => client.restoreAccount(key));
            if (opened) go(LOBBY); // 하던 곳은 이전 계정의 것이라 로비로 간다.
            return opened !== null;
          }}
          onSignOut={async () => {
            if ((await attempt(client.signOut)) !== null) go(LOBBY);
          }}
          onDelete={() => setDeleting(true)}
        />
      </main>
      <Suspense fallback={null}>
        {deleting && account ? (
          <DeleteAccountDialog
            account={account}
            busy={working}
            onDelete={async () => {
              if ((await attempt(client.deleteAccount)) !== null) go(`${LOBBY}?deleted=1`);
            }}
            onManage={() => void manage()}
            onClose={() => setDeleting(false)}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
