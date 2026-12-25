import type { Account, PlanId } from "../protocol/account";
import { ACCOUNT, type Requester } from "./request";

/** 어느 화면에서든 같은 계정에 하는 일. */
export const accountCalls = ({ getAccount, post, requestText }: Requester) => ({
  getAccount,
  signOut: () => requestText(`${ACCOUNT}/sign-out`, { method: "POST" }),
  deleteAccount: () => requestText(ACCOUNT, { method: "DELETE" }),
  createAccountKey: () => post<{ key: string }>(`${ACCOUNT}/keys`),
  restoreAccount: (key: string) => post<Account>(`${ACCOUNT}/restore`, { key }),
  checkout: (plan: PlanId) => post<{ url: string }>(`${ACCOUNT}/checkout`, { plan }),
  openPortal: () => post<{ url: string }>(`${ACCOUNT}/portal`),
});

export type AccountClient = ReturnType<typeof accountCalls>;
