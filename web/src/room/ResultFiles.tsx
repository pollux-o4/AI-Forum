import { useState } from "react";
import { later } from "../later";
import { type Post, titleOfFile } from "../protocol/room";
import { Icon } from "../ui/Icon";

const FileDialog = later(() => import("./FileDialog").then((m) => m.FileDialog));

interface ResultFilesProps {
  names: readonly string[];
  onRead: () => Promise<Post | null>;
  hrefOf: (index: number) => string;
}

/** AI가 만들어 온 문서. 받지 않고도 그 자리에서 읽고, 필요하면 저장한다. */
export function ResultFiles({ names, onRead, hrefOf }: ResultFilesProps) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul aria-label="결과 파일" className="my-1 flex flex-col gap-2">
        {names.map((name, index) => (
          <li key={name}>
            <button
              type="button"
              onPointerEnter={FileDialog.preload}
              onClick={() => setOpen(index)}
              className="choice flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
            >
              <span className="text-accent">
                <Icon name="document" size={22} />
              </span>
              <span className="line-clamp-2 min-w-0 flex-1 text-[0.9375rem] font-semibold">
                {titleOfFile(name)}
              </span>
              <span className="shrink-0 text-sm text-muted">열기</span>
            </button>
          </li>
        ))}
      </ul>
      {open === null ? null : (
        <FileDialog
          name={names[open]}
          index={open}
          href={hrefOf(open)}
          onRead={onRead}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
