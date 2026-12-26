import { useState } from "react";
import type { Post } from "../protocol/room";

/** 긴 글은 궁금할 때 가져온다. 다른 글을 가리키게 되면 key를 바꿔 새로 시작한다. */
export function ReadMore({ onRead }: { onRead: () => Promise<Post | null> }) {
  const [body, setBody] = useState<string | null>(null);
  if (body) {
    return <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-muted">{body}</p>;
  }
  return (
    <button
      type="button"
      onClick={() => void onRead().then((post) => setBody(post?.body ?? null))}
      className="btn btn-plain -ml-3 self-start"
    >
      자세히 보기
    </button>
  );
}
