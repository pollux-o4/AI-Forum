/** AI가 만든 마크다운 문서를 안전한 블록 구조로 바꾼다. 입력 길이에 비례해 끝난다. */

export type Inline =
  | { type: "text"; value: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; value: string }
  | { type: "link"; label: string; href: string };

export interface ListItem {
  content: Inline[];
  checked?: boolean;
  children?: ListItem[];
}

export type Block =
  | { type: "heading"; level: 1 | 2 | 3 | 4; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: ListItem[] }
  | { type: "table"; headers: Inline[][]; rows: Inline[][][] }
  | { type: "blockquote"; children: Inline[] }
  | { type: "code"; lang: string; value: string }
  | { type: "hr" };

/** http/https 링크만 허용한다. */
export function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  return /^https?:\/\//i.test(trimmed);
}

function isRuleLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3) return false;
  const ch = trimmed[0];
  if (ch !== "-" && ch !== "*" && ch !== "_") return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const c = trimmed[i];
    if (c !== ch && c !== " ") return false;
  }
  return true;
}

function parseHeading(line: string): { level: 1 | 2 | 3 | 4; text: string } | null {
  let count = 0;
  while (count < line.length && line[count] === "#") count += 1;
  if (count < 1 || count > 4) return null;
  if (line[count] !== " ") return null;
  return { level: count as 1 | 2 | 3 | 4, text: line.slice(count + 1) };
}

function parseListMarker(line: string): {
  indent: number;
  ordered: boolean;
  checked?: boolean;
  text: string;
} | null {
  let indent = 0;
  while (indent < line.length && (line[indent] === " " || line[indent] === "\t")) {
    indent += line[indent] === "\t" ? 2 : 1;
  }
  const rest = line.slice(indent);
  if (rest.startsWith("- [ ] ") || rest.startsWith("* [ ] ")) {
    return { indent, ordered: false, checked: false, text: rest.slice(6) };
  }
  if (
    rest.startsWith("- [x] ") ||
    rest.startsWith("- [X] ") ||
    rest.startsWith("* [x] ") ||
    rest.startsWith("* [X] ")
  ) {
    return { indent, ordered: false, checked: true, text: rest.slice(6) };
  }
  if (rest.startsWith("- ") || rest.startsWith("* ")) {
    return { indent, ordered: false, text: rest.slice(2) };
  }
  let digits = 0;
  while (digits < rest.length && rest[digits] >= "0" && rest[digits] <= "9") digits += 1;
  if (digits > 0 && rest[digits] === "." && rest[digits + 1] === " ") {
    return { indent, ordered: true, text: rest.slice(digits + 2) };
  }
  return null;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  for (const cell of cells) {
    const c = cell.trim();
    if (c.length === 0) return false;
    let dashes = 0;
    for (let i = 0; i < c.length; i += 1) {
      const ch = c[i];
      if (ch === "-") dashes += 1;
      else if (ch === ":" && (i === 0 || i === c.length - 1)) continue;
      else return false;
    }
    if (dashes === 0) return false;
  }
  return true;
}

function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}

/** 문장 안의 굵게, 기울임, 코드, 링크를 한 번의 순회로 해석한다. */
function parseInline(text: string): Inline[] {
  const nodes: Inline[] = [];
  let i = 0;
  let buf = "";

  const flush = () => {
    if (buf.length > 0) {
      nodes.push({ type: "text", value: buf });
      buf = "";
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // 인라인 코드
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        nodes.push({ type: "code", value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 굵게
    if (ch === "*" && text[i + 1] === "*") {
      const end = text.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        nodes.push({ type: "strong", children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // 기울임
    if (ch === "*") {
      const end = text.indexOf("*", i + 1);
      if (end > i + 1) {
        flush();
        nodes.push({ type: "em", children: parseInline(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }

    // 링크 [label](url)
    if (ch === "[") {
      const closeBracket = text.indexOf("]", i + 1);
      if (closeBracket > i + 1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          flush();
          nodes.push({
            type: "link",
            label: text.slice(i + 1, closeBracket),
            href: text.slice(closeBracket + 2, closeParen),
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    buf += ch;
    i += 1;
  }

  flush();
  return nodes;
}

/** 마크다운 문자열을 블록 배열로 바꾼다. */
export function parseMarkdown(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    // 코드 블록
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", lang, value: codeLines.join("\n") });
      continue;
    }

    // 구분선
    if (isRuleLine(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // 제목 (# ~ ####)
    const heading = parseHeading(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading.level,
        children: parseInline(heading.text),
      });
      i += 1;
      continue;
    }

    // 인용
    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quoteLines.push(lines[i].slice(2));
        i += 1;
      }
      blocks.push({ type: "blockquote", children: parseInline(quoteLines.join(" ")) });
      continue;
    }

    // 표
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line).map((cell) => parseInline(cell));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i].trim().length > 0 && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]).map((cell) => parseInline(cell)));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // 목록 (한 단계 중첩 지원)
    const listMarker = parseListMarker(line);
    if (listMarker) {
      const ordered = listMarker.ordered;
      const baseIndent = listMarker.indent;
      const items: ListItem[] = [];

      while (i < lines.length) {
        const current = parseListMarker(lines[i]);
        if (!current) break;
        if (current.indent > baseIndent && items.length > 0) {
          const parent = items[items.length - 1];
          if (!parent.children) parent.children = [];
          parent.children.push({
            content: parseInline(current.text),
            checked: current.checked,
          });
          i += 1;
          continue;
        }
        if (current.ordered !== ordered) break;
        items.push({
          content: parseInline(current.text),
          checked: current.checked,
        });
        i += 1;
      }

      blocks.push({ type: "list", ordered, items });
      continue;
    }

    // 문단
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      if (next.trim().length === 0) break;
      if (
        next.trim().startsWith("```") ||
        isRuleLine(next) ||
        parseHeading(next) !== null ||
        next.startsWith("> ") ||
        parseListMarker(next) !== null ||
        (next.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: "paragraph", children: parseInline(paraLines.join("\n")) });
  }

  return blocks;
}
