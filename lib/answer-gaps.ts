// The gaps a draft leaves for the firm, such as "[ADD: name of the supervisor]".
// Each one becomes a box on the page, and what's typed goes back in its place, so
// nobody has to find it in the text or work round the marks of a table.

import { isDivider, isRow, tableCells } from "@/lib/answer-format";

const GAP = /\[ADD:\s*([^\]]*)\]/gi;
const BLANK = "____";
const LIST_MARK = /^\s*(?:[-*•]|\d+[.)]|>)\s+/;

export interface Gap {
  /** The same for a gap that comes up twice, so it is only asked for once. */
  key: string;
  label: string;
  /** Where it goes: its sentence with a blank in it, or its row and column. */
  context: string;
}

/** The sentences of a line. Put together again, they are the line. */
export function sentencesOf(line: string): string[] {
  // A gap can hold a full stop or a question mark, so hide them while splitting.
  const gaps: string[] = [];
  return line
    .replace(GAP, (gap) => `\u0001${gaps.push(gap) - 1}\u0002`)
    .split(/(?<=[.!?]["'”’)*]*)(?=\s+["'“‘(*]*[A-Z\u0001£\d])/)
    .map((s) => s.replace(/\u0001(\d+)\u0002/g, (_, n) => gaps[Number(n)]));
}

const withoutMarks = (text: string) =>
  text
    .replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+|>\s*)/, "")
    .replace(/\*\*/g, "")
    .trim();
const withBlanks = (text: string) => withoutMarks(text.replace(GAP, BLANK));

function gap(rawLabel: string, context: string, inTable: boolean): Gap {
  const label = rawLabel.trim() || "What goes here";
  // "Name" or "date" twice is two things. "Name of the supervisor" twice is one.
  const once = !inTable && label.includes(" ");
  return {
    key: (once ? label : `${label}|${context}`)
      .toLowerCase()
      .replace(/\s+/g, " "),
    label: label[0].toUpperCase() + label.slice(1),
    context,
  };
}

/**
 * Goes through the text a sentence or a table cell at a time. `change` gets each
 * one that has gaps, and returns what to put there, or null to take it out.
 */
function walk(
  text: string,
  change: (part: string, at: (label: string) => Gap) => string | null,
): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const has = (part: string) => part.search(GAP) >= 0;
  let header: string[] = [];
  let removed = false;
  const kept = lines.flatMap((line, i) => {
    if (!isRow(line)) {
      header = [];
      if (!has(line)) return [line];
      const parts = sentencesOf(line).map((s) =>
        has(s) ? change(s, (label) => gap(label, withBlanks(s), false)) : s,
      );
      if (!parts.includes(null)) return [parts.join("")];
      removed = true;
      const mark = line.match(LIST_MARK)?.[0] ?? "";
      const rest = parts
        .filter((p) => p !== null)
        .join("")
        .trim();
      if (!withoutMarks(rest)) return [];
      // The list mark went with the first sentence.
      return [parts[0] === null ? mark + rest : rest];
    }
    if (isDivider(lines[i + 1] ?? "")) header = tableCells(line);
    if (!has(line)) return [line];
    const cells = tableCells(line);
    const row = withBlanks(cells[0]);
    const parts = cells.map((cell, c) =>
      has(cell)
        ? change(cell, (label) =>
            gap(
              label,
              [
                c > 0 && !row.includes(BLANK) && row,
                header !== cells && withoutMarks(header[c] ?? ""),
                // Two rows with nothing to tell them apart are still two.
                row.includes(BLANK) && `row ${i}`,
              ]
                .filter(Boolean)
                .join(", "),
              true,
            ),
          )
        : cell,
    );
    if (parts.includes(null)) {
      removed = true;
      const left = parts.slice(1).some((p) => p !== null && p !== "");
      if (parts[0] === null || !left) return [];
    }
    return [`| ${parts.map((p) => p ?? "").join(" | ")} |`];
  });
  return removed ? tidy(kept) : kept.join("\n");
}

/** Takes out headings and tables that have nothing left in them. */
function tidy(lines: string[]): string {
  const isHeading = (line?: string) => /^\s*#{1,6}\s/.test(line ?? "");
  let left = lines.filter(
    (line, i) =>
      !(
        isRow(line) &&
        ((isDivider(lines[i + 1] ?? "") && !isRow(lines[i + 2] ?? "")) ||
          (isDivider(line) && !isRow(lines[i + 1] ?? "")))
      ),
  );
  left = left.filter((line, i) => {
    if (!isHeading(line)) return true;
    const next = left.slice(i + 1).find((l) => l.trim());
    return next !== undefined && !isHeading(next);
  });
  return left
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Takes out each sentence, list item or table row that `isNote` picks out. */
export function dropSentences(
  text: string,
  isNote: (sentence: string) => boolean,
): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const kept = lines.flatMap((line) => {
    if (isRow(line)) return isNote(line) ? [] : [line];
    const parts = sentencesOf(line);
    const left = parts.filter((s) => !isNote(s));
    if (left.length === parts.length) return [line];
    const mark = line.match(LIST_MARK)?.[0] ?? "";
    const rest = left.join("").trim();
    if (!withoutMarks(rest)) return [];
    return [left[0] === parts[0] ? rest : mark + rest];
  });
  return kept.length === lines.length && kept.every((l, i) => l === lines[i])
    ? text
    : tidy(kept);
}

/** What to ask the firm for, in the order it comes up. */
export function findGaps(text: string): Gap[] {
  const found = new Map<string, Gap>();
  walk(text, (part, at) => {
    for (const [, label] of part.matchAll(GAP)) {
      const g = at(label);
      if (!found.has(g.key)) found.set(g.key, g);
    }
    return part;
  });
  return [...found.values()];
}

/**
 * Puts what the firm typed in its place. A null leaves the thing out: its sentence
 * goes, or its table cell is left empty. Anything not typed yet stays a gap.
 */
export function fillGaps(
  text: string,
  values: Record<string, string | null>,
): string {
  return walk(text, (part, at) => {
    let out = false;
    const filled = part.replace(
      new RegExp(`${GAP.source}([.,]?)`, "gi"),
      (whole: string, label: string, stop: string, offset: number) => {
        const value = values[at(label).key];
        if (value === null) out = true;
        // These would end the line, the table cell or the gap itself.
        const typed = value
          ?.replace(/\s+/g, " ")
          .replace(/\|/g, "/")
          .replace(/[[\]]/g, "")
          .trim();
        if (!typed) return whole;
        const last = !stop && offset + whole.length === part.length;
        return last ? typed : typed.replace(/[.,]+$/, "") + stop;
      },
    );
    return out ? null : filled;
  });
}
