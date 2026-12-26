import { useEffect, useState } from "react";
import { Dialog } from "../hud/Dialog";
import { type Post, titleOfFile } from "../protocol/room";
import { CopyButton } from "../ui/CopyButton";
import { Markdown } from "../ui/Markdown";

interface FileDialogProps {
  name: string;
  /** 보고에 담긴 순서. */
  index: number;
  /** 저장할 주소. */
  href: string;
  onRead: () => Promise<Post | null>;
  onClose: () => void;
}

/** 결과 문서 하나. 마크다운은 문서로, 나머지는 적힌 그대로 보여 준다. */
export function FileDialog({ name, index, href, onRead, onClose }: FileDialogProps) {
  const [content, setContent] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 창 하나는 파일 하나만 읽는다.
  useEffect(() => {
    void onRead().then((post) =>
      setContent(post?.files?.[index]?.content ?? "내용을 불러오지 못했어요."),
    );
  }, []);
  return (
    <Dialog
      title={titleOfFile(name)}
      onClose={onClose}
      actions={
        <>
          <CopyButton label="문서" value={content ?? ""} />
          <a href={href} download={name} className="btn btn-primary max-sm:flex-1">
            파일로 저장
          </a>
        </>
      }
    >
      <div aria-busy={content === null} className="min-h-[50dvh]">
        {content === null ? null : /\.(md|markdown)$/i.test(name) ? (
          <Markdown text={content} />
        ) : (
          <pre className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{content}</pre>
        )}
      </div>
    </Dialog>
  );
}
