import * as fc from "fast-check";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";
import { type Block, type Inline, isSafeHref, parseMarkdown } from "./markdown";

function inlineText(node: Inline): string {
  switch (node.type) {
    case "text":
    case "code":
      return node.value;
    case "strong":
    case "em":
      return collectInlineText(node.children);
    case "link":
      return `${node.label} ${node.href}`;
  }
}

function collectInlineText(nodes: readonly Inline[]): string {
  return nodes.map(inlineText).join("");
}

function blockText(block: Block): string {
  switch (block.type) {
    case "heading":
    case "paragraph":
    case "blockquote":
      return collectInlineText(block.children);
    case "code":
      return `${block.lang} ${block.value}`;
    case "list":
      return block.items
        .map(
          (item) =>
            collectInlineText(item.content) +
            (item.children ? item.children.map((c) => collectInlineText(c.content)).join("") : ""),
        )
        .join("");
    case "table":
      return (
        block.headers.map(collectInlineText).join("") +
        block.rows.map((row) => row.map(collectInlineText).join("")).join("")
      );
    case "hr":
      return "";
  }
}

function collectBlockText(blocks: readonly Block[]): string {
  return blocks.map(blockText).join("");
}

function onlyWords(text: string): string {
  return text.replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, "");
}

describe("forum_014 markdown", () => {
  it("forum_014 아무 문자열이나 던지지 않고 영숫자·한글이 사라지지 않는다", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const blocks = parseMarkdown(input);
        const output = collectBlockText(blocks);
        const expectedChars = new Set(onlyWords(input));
        const actualChars = new Set(onlyWords(output));
        for (const ch of expectedChars) {
          expect(actualChars.has(ch)).toBe(true);
        }
      }),
    );
  });

  it("forum_014 javascript: 링크는 링크가 되지 않는다", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 30 }), (label) => {
        const safeLabel = label.replace(/[[\]()]/g, "");
        const md = `[${safeLabel || "클릭"}](javascript:alert(1))`;
        const html = renderToStaticMarkup(Markdown({ text: md }));
        expect(isSafeHref("javascript:alert(1)")).toBe(false);
        expect(html).not.toContain("<a ");
        expect(html).not.toContain("href=");
      }),
    );
  });

  it("forum_014 대표 문서 구조를 해석한다", () => {
    const doc = `# 제목

문단 **굵게** *기울임* \`코드\` [링크](https://example.com)

- 항목 1
  - 하위 항목
- [x] 완료

| 칸1 | 칸2 |
| --- | --- |
| 값1 | 값2 |

> 인용문

\`\`\`ts
const x = 1;
\`\`\`

---`;
    const blocks = parseMarkdown(doc);
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "table",
      "blockquote",
      "code",
      "hr",
    ]);
    const html = renderToStaticMarkup(Markdown({ text: doc }));
    expect(html).toContain("<h3");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('class="scroll-area');
    expect(html).toContain('tabindex="0"');
  });
});
