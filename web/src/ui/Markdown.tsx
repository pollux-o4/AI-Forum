import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { type Block, type Inline, isSafeHref, type ListItem, parseMarkdown } from "./markdown";

/** 읽는 동안 순서가 바뀌지 않는 글이라 자리 번호가 곧 이름이다. */
const each = <T,>(items: readonly T[], draw: (item: T, key: number) => ReactNode) =>
  items.map((item, index) => draw(item, index));

const words = (nodes: readonly Inline[]): ReactNode => each(nodes, word);

function word(node: Inline, key: number): ReactNode {
  switch (node.type) {
    case "text":
      return node.value;
    case "strong":
      return (
        <strong key={key} className="font-semibold">
          {words(node.children)}
        </strong>
      );
    case "em":
      return <em key={key}>{words(node.children)}</em>;
    case "code":
      return (
        <code key={key} className="rounded-md bg-fill px-1.5 py-0.5 font-mono text-[0.875em]">
          {node.value}
        </code>
      );
    case "link":
      return isSafeHref(node.href) ? (
        <a
          key={key}
          href={node.href.trim()}
          target="_blank"
          rel="noreferrer"
          className="text-info underline underline-offset-4"
        >
          {node.label}
        </a>
      ) : (
        node.label
      );
  }
}

const HEADINGS = {
  1: "mt-2 text-xl font-bold tracking-[-0.02em]",
  2: "mt-4 text-[1.0625rem] font-semibold",
  3: "mt-2 font-semibold",
  4: "font-semibold text-muted",
} as const;

function List({ ordered, items }: { ordered: boolean; items: readonly ListItem[] }) {
  const Tag = ordered ? "ol" : "ul";
  const tasks = items.some(({ checked }) => checked !== undefined);
  return (
    <Tag
      className={`flex flex-col gap-1.5 ${tasks ? "" : `pl-5 marker:text-faint ${ordered ? "list-decimal" : "list-disc"}`}`}
    >
      {each(items, ({ checked, content, children }, key) => (
        <li key={key} className={tasks ? "flex gap-2.5" : ""}>
          {checked === undefined ? null : (
            <span
              className={`mt-1 grid h-4.5 w-4.5 shrink-0 place-items-center rounded-md ${checked ? "bg-good text-canvas" : "bg-fill-strong"}`}
            >
              {checked ? <Icon name="check" size={12} /> : null}
              <span className="sr-only">{checked ? "완료" : "할 일"}</span>
            </span>
          )}
          <span className="min-w-0">
            {words(content)}
            {children?.length ? <List ordered={false} items={children} /> : null}
          </span>
        </li>
      ))}
    </Tag>
  );
}

function Table({ headers, rows }: Extract<Block, { type: "table" }>) {
  return (
    <section
      aria-label="표"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: 옆으로 넘치는 표를 키보드로도 밀 수 있어야 한다.
      tabIndex={0}
      className="scroll-area rounded-2xl bg-fill"
    >
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr>
            {each(headers, (cell, key) => (
              <th key={key} className="px-4 py-2.5 font-semibold whitespace-nowrap text-muted">
                {words(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {each(rows, (row, key) => (
            <tr key={key} className="border-t border-line align-top">
              {each(row, (cell, column) => (
                <td key={column} className="min-w-20 px-4 py-2.5">
                  {words(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function part(block: Block, key: number): ReactNode {
  switch (block.type) {
    case "heading": {
      // 창 제목(h2) 아래에 놓이므로 문서의 #은 h3부터 시작한다.
      const Tag = `h${block.level + 2}` as "h3" | "h4" | "h5" | "h6";
      return (
        <Tag key={key} className={HEADINGS[block.level]}>
          {words(block.children)}
        </Tag>
      );
    }
    case "paragraph":
      return (
        <p key={key} className="whitespace-pre-wrap">
          {words(block.children)}
        </p>
      );
    case "list":
      return <List key={key} ordered={block.ordered} items={block.items} />;
    case "table":
      return <Table key={key} {...block} />;
    case "blockquote":
      return (
        <blockquote key={key} className="border-l-2 border-accent pl-4 text-muted">
          {words(block.children)}
        </blockquote>
      );
    case "code":
      return (
        <pre
          key={key}
          className="rounded-2xl bg-fill p-4 font-mono text-sm wrap-anywhere whitespace-pre-wrap"
        >
          <code>{block.value}</code>
        </pre>
      );
    case "hr":
      return <hr key={key} className="border-line" />;
  }
}

/** AI가 만든 마크다운 문서. 정해 둔 요소로만 그려, 글에 섞인 HTML이 실행되지 않는다. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 text-[0.9375rem] leading-relaxed wrap-anywhere">
      {each(parseMarkdown(text), part)}
    </div>
  );
}
