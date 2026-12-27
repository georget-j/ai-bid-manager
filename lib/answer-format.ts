// The light formatting an answer can carry: "### " headings, "- " and "1. "
// lists, "> " quotes, "**bold**" and "|" tables. The question card and the Word
// file both read answers through here, so they always agree. Anything else is
// plain text, and an answer with no marks at all is just paragraphs.

export type Inline = { text: string; style: "plain" | "bold" | "gap" };

export type AnswerBlock =
  | { type: "heading" | "paragraph" | "quote"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "table"; header: Inline[][]; rows: Inline[][][] };

// A single star may sit inside the bold: "**Old Tolbooth (Grade II* listed)**".
const MARKS = /(\*\*.+?\*\*(?!\*)|\[ADD:[^\]]*\])/i;

export function parseInline(text: string): Inline[] {
  return text
    .split(MARKS)
    .filter(Boolean)
    .flatMap((part): Inline[] => {
      if (/^\[ADD:/i.test(part)) return [{ text: part, style: "gap" }];
      if (!/^\*\*.+\*\*$/.test(part)) return [{ text: part, style: "plain" }];
      // A gap inside bold text still has to stand out as a gap.
      return parseInline(part.slice(2, -2)).map((i) =>
        i.style === "plain" ? { ...i, style: "bold" } : i,
      );
    });
}

export function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
}

export const isRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
export const isDivider = (line: string) => /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(line);
const LIST_ITEM = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/;

export function parseAnswer(text: string): AnswerBlock[] {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: AnswerBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (isRow(line) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const header = tableCells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && isRow(lines[i]); i++) {
        const row = tableCells(lines[i]);
        rows.push(header.map((_, c) => row[c] ?? ""));
      }
      i--;
      blocks.push({
        type: "table",
        header: header.map(parseInline),
        rows: rows.map((row) => row.map(parseInline)),
      });
      continue;
    }

    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      blocks.push({
        type: "heading",
        content: parseInline(heading[1].replace(/\*\*/g, "")),
      });
      continue;
    }

    const item = line.match(LIST_ITEM);
    if (item) {
      const ordered = item[1] !== undefined;
      const last = blocks.at(-1);
      const content = parseInline(item[2]);
      if (last?.type === "list" && last.ordered === ordered) {
        last.items.push(content);
      } else {
        blocks.push({ type: "list", ordered, items: [content] });
      }
      continue;
    }

    const quote = line.match(/^>\s*(.*)$/);
    blocks.push(
      quote
        ? { type: "quote", content: parseInline(quote[1]) }
        : { type: "paragraph", content: parseInline(line) },
    );
  }
  return blocks;
}

/** Words the buyer will read. Formatting marks don't count. */
export function countWords(text: string): number {
  const plain = (content: Inline[]) => content.map((i) => i.text).join("");
  return parseAnswer(text)
    .flatMap((block) => {
      if (block.type === "list") return block.items.map(plain);
      if (block.type === "table") {
        return [block.header, ...block.rows].flat().map(plain);
      }
      return [plain(block.content)];
    })
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
}
