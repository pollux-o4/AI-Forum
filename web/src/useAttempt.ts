import { useCallback, useState } from "react";

/** 요청 하나를 보내는 한 가지 길. 보내는 동안을 알리고, 실패하면 이유를 넘긴 뒤 null을 준다. */
export function useAttempt(onError: (err: unknown) => void) {
  const [working, setWorking] = useState(false);
  const attempt = useCallback(
    async <T>(call: () => Promise<T>): Promise<T | null> => {
      setWorking(true);
      try {
        return await call();
      } catch (err) {
        onError(err);
        return null;
      } finally {
        setWorking(false);
      }
    },
    [onError],
  );
  return [working, attempt] as const;
}
