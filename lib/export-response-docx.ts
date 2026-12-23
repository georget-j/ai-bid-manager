// The Word file of a tender response.
//
// It has to hold up in Word, Google Docs and a phone's file preview, so it uses
// real heading styles, Arial (on every device), tables with fixed widths, and no
// text boxes or fields that need updating. Check a change in all of them.

import {
  AlignmentType,
  BorderStyle,
  BookmarkEnd,
  BookmarkStart,
  Document,
  Footer,
  HeadingLevel,
  HeightRule,
  InternalHyperlink,
  LevelFormat,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
  type IParagraphOptions,
  type IRunOptions,
} from "docx";
import JSZip from "jszip";
import {
  countWords,
  parseAnswer,
  parseInline,
  type Inline,
} from "@/lib/answer-format";
import { PRESET_SOURCE } from "@/lib/response-preset";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ResponseQuestion {
  id: string;
  question_text: string;
  section_ref: string | null;
  source_document?: string | null;
  question_class: "question" | "requirement" | "guidance";
  sort_order: number | null;
  word_limit: number | null;
  ai_draft: string | null;
  answer_status: string;
}

export interface ResponseOpportunity {
  title: string;
  buyer_name: string | null;
  source_id?: string | null;
}

/** A short fact for the cover, such as "Trading since" and "2009". */
export interface CoverFact {
  label: string;
  value: string;
}

export interface ExportGapResult {
  question_text: string;
  section_ref: string | null;
  coverage: "covered" | "partial" | "missing" | "expired";
  risk_level: "low" | "medium" | "high";
  gap_note: string;
}

export interface ExportGapReport {
  client_name: string;
  coverage_score: number;
  covered: number;
  partial: number;
  missing: number;
  expired: number;
  results: ExportGapResult[];
}

// ── Look ──────────────────────────────────────────────────────────────────────

const FONT = "Arial";
const INK = "16243A";
const TILE = "B4472A"; // clay roof tile
const TEXT = "2B3442";
const MUTED = "667085";
const RULE = "D9DDE3";
const PAPER = "F6F3EE";
const GAP_FILL = "FFE9A8";

/** A4 with 2 cm margins, in twentieths of a point. */
const MARGIN = 1134;
const WIDTH = 11906 - MARGIN * 2;

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "auto" };
const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};

type Child = Paragraph | Table;

/** Line spacing. Without the rule spelled out, some viewers overlap the lines. */
const lines = (times: number) => ({
  line: Math.round(times * 240),
  lineRule: LineRuleType.AUTO,
});

function run(text: string, opts: Omit<IRunOptions, "text"> = {}) {
  return new TextRun({ text, ...opts });
}

function para(text: string, run_: IRunOptions, opts: IParagraphOptions = {}) {
  return new Paragraph({ ...opts, children: [run(text, run_)] });
}

function inline(content: Inline[], opts: IRunOptions = {}): TextRun[] {
  return content.map(({ text, style }) =>
    run(text, {
      ...opts,
      ...(style === "bold" ? { bold: true, color: opts.color ?? INK } : {}),
      ...(style === "gap"
        ? {
            bold: true,
            color: "7A4B00",
            shading: { type: ShadingType.CLEAR, color: "auto", fill: GAP_FILL },
          }
        : {}),
    }),
  );
}

function fill(color: string) {
  return { type: ShadingType.CLEAR, color: "auto", fill: color };
}

function shares(parts: number[], total = WIDTH): number[] {
  const sum = parts.reduce((a, b) => a + b, 0);
  const widths = parts.map((p) => Math.floor((p / sum) * total));
  widths[0] += total - widths.reduce((a, b) => a + b, 0);
  return widths;
}

// ── Tables ────────────────────────────────────────────────────────────────────

const plain = (content: Inline[]) => content.map((i) => i.text).join("");

/** Every column fits its longest word. Wordier ones share what is left. */
function columnWidths(rows: Inline[][][]): number[] {
  const cells = rows[0].map((_, c) => rows.map((row) => plain(row[c])));
  const least = cells.map((column) => {
    const longest = Math.max(
      ...column.flatMap((text) => text.split(/\s+/)).map((w) => w.length),
    );
    // About 115 a letter in this size, plus the cell's side margins.
    return Math.min(longest, 16) * 115 + 260;
  });
  const spare = WIDTH - least.reduce((a, b) => a + b, 0);
  if (spare <= 0) return shares(least);
  const extra = shares(
    cells.map((column) => {
      const letters = column.reduce((n, text) => n + text.length, 0);
      return Math.min(letters / column.length, 80) + 1;
    }),
    spare,
  );
  return least.map((width, c) => width + extra[c]);
}

function dataTable(
  header: Inline[][],
  rows: Inline[][][],
  widths = columnWidths([header, ...rows]),
): Child[] {
  const line = { style: BorderStyle.SINGLE, size: 4, color: RULE };
  const cell = (content: Inline[], c: number, head: boolean) =>
    new TableCell({
      width: { size: widths[c], type: WidthType.DXA },
      margins: { top: 100, bottom: 100, left: 120, right: 120 },
      shading: head ? fill(INK) : undefined,
      children: [
        new Paragraph({
          spacing: { before: 0, after: 0, ...lines(1.1) },
          keepNext: head,
          children: inline(content, {
            size: 18,
            ...(head
              ? { bold: true, color: "FFFFFF" }
              : c === 0
                ? { bold: true, color: INK }
                : {}),
          }),
        }),
      ],
    });
  return [
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, bottom: line, insideHorizontal: line },
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: header.map((h, c) => cell(h, c, true)),
        }),
        ...rows.map(
          (row) =>
            new TableRow({
              cantSplit: true,
              children: row.map((content, c) => cell(content, c, false)),
            }),
        ),
      ],
    }),
    new Paragraph({ spacing: { before: 0, after: 120 }, children: [] }),
  ];
}

const textTable = (header: string[], rows: string[][], parts: number[]) =>
  dataTable(
    header.map(parseInline),
    rows.map((row) => row.map(parseInline)),
    shares(parts),
  );

// ── Cover and contents ────────────────────────────────────────────────────────

function cover(
  orgName: string,
  opportunity: ResponseOpportunity,
  facts: CoverFact[],
  forBuyer: boolean,
): Child[] {
  const today = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const panel = (children: Paragraph[], height: number, bottom: boolean) =>
    new TableRow({
      height: { value: height, rule: HeightRule.ATLEAST },
      children: [
        new TableCell({
          width: { size: WIDTH, type: WidthType.DXA },
          verticalAlign: bottom ? VerticalAlign.BOTTOM : VerticalAlign.TOP,
          margins: { top: 480, bottom: 480, left: 560, right: 560 },
          shading: fill(INK),
          children,
        }),
      ],
    });
  const detail = (label: string, value: string) =>
    new Paragraph({
      spacing: { after: 60 },
      children: [
        run(`${label}  `, { color: MUTED, size: 19 }),
        run(value, { color: INK, size: 19, bold: true }),
      ],
    });

  return [
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: [WIDTH],
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [
        panel(
          [para(orgName, { bold: true, size: 26, color: "FFFFFF" })],
          3000,
          false,
        ),
        panel(
          [
            para(
              forBuyer ? "Our proposal" : "Working copy, not for the buyer",
              { bold: true, size: 22, color: "F0A58C" },
              { spacing: { after: 160 } },
            ),
            para(
              opportunity.title,
              {
                bold: true,
                size: opportunity.title.length > 70 ? 44 : 60,
                color: "FFFFFF",
              },
              { style: "Title", spacing: { after: 200 } },
            ),
            ...(opportunity.buyer_name
              ? [
                  para(`For ${opportunity.buyer_name}`, {
                    size: 26,
                    color: "D5DBE5",
                  }),
                ]
              : []),
          ],
          7400,
          true,
        ),
      ],
    }),
    new Paragraph({ spacing: { after: 240 }, children: [] }),
    ...(facts.length > 0 ? [factGrid(facts)] : []),
    new Paragraph({ spacing: { after: 200 }, children: [] }),
    detail("Prepared by", orgName),
    detail("Date", today),
    ...(opportunity.source_id
      ? [detail("Reference", opportunity.source_id)]
      : []),
  ];
}

/** Two across, so the values stay on one line on a phone. */
function factGrid(facts: CoverFact[]): Table {
  const widths = shares([1, 1]);
  const pairs = Array.from({ length: Math.ceil(facts.length / 2) }, (_, i) =>
    facts.slice(i * 2, i * 2 + 2),
  );
  return new Table({
    width: { size: WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: {
      ...NO_BORDERS,
      insideHorizontal: {
        style: BorderStyle.SINGLE,
        size: 24,
        color: "FFFFFF",
      },
      insideVertical: { style: BorderStyle.SINGLE, size: 24, color: "FFFFFF" },
    },
    rows: pairs.map(
      (pair) =>
        new TableRow({
          cantSplit: true,
          children: widths.map(
            (size, c) =>
              new TableCell({
                width: { size, type: WidthType.DXA },
                margins: { top: 160, bottom: 160, left: 240, right: 160 },
                shading: pair[c] ? fill(PAPER) : undefined,
                children: pair[c]
                  ? [
                      para(
                        pair[c].label,
                        { size: 17, color: MUTED },
                        { spacing: { after: 40 } },
                      ),
                      para(
                        pair[c].value,
                        { bold: true, size: 24, color: INK },
                        { spacing: { after: 0 } },
                      ),
                    ]
                  : [new Paragraph({ children: [] })],
              }),
          ),
        }),
    ),
  });
}

const anchor = (i: number) => `section-${i + 1}`;

function contents(labels: string[]): Child[] {
  const line = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: RULE,
    space: 5,
  };
  return [
    para(
      "What\u2019s inside",
      { bold: true, size: 36, color: INK },
      { pageBreakBefore: true, spacing: { after: 200 } },
    ),
    ...labels.map(
      (label, i) =>
        new Paragraph({
          spacing: { before: 0, after: 0 },
          tabStops: [{ type: TabStopType.LEFT, position: 560 }],
          border: {
            bottom: line,
            between: line,
          },
          children: [
            new InternalHyperlink({
              anchor: anchor(i),
              children: [
                run(`${i + 1}\t`, { bold: true, color: TILE }),
                run(label, { color: INK }),
              ],
            }),
          ],
        }),
    ),
  ];
}

// ── Answers ───────────────────────────────────────────────────────────────────

/** The client's words, with who said them on a line below. */
function quoteRuns(content: Inline[]): TextRun[] {
  const words = { size: 24, color: INK };
  const [, quote, who] =
    plain(content).match(/^(["\u201c].*["\u201d])[\s,\u2013\u2014-]+(.+)$/) ??
    [];
  if (!who || content.some((i) => i.style === "gap")) {
    return inline(content, words);
  }
  return [run(quote, words), run(who, { break: 1, size: 19, color: MUTED })];
}

function answerBlocks(text: string): Child[] {
  return parseAnswer(text).flatMap((block, i, blocks): Child[] => {
    switch (block.type) {
      case "heading":
        return [
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            children: inline(block.content, { color: INK }),
          }),
        ];
      case "list":
        return block.items.map(
          (item) =>
            new Paragraph({
              numbering: {
                reference: block.ordered ? "steps" : "bullets",
                level: 0,
              },
              spacing: { after: 80 },
              children: inline(item),
            }),
        );
      case "quote":
        return [
          new Paragraph({
            indent: { left: 280, right: 280 },
            spacing: { before: 160, after: 200 },
            border: {
              left: {
                style: BorderStyle.SINGLE,
                size: 24,
                color: TILE,
                space: 12,
              },
            },
            children: quoteRuns(block.content),
          }),
        ];
      case "table":
        return dataTable(block.header, block.rows);
      default:
        return [
          new Paragraph({
            keepNext: blocks[i + 1]?.type === "table",
            children: inline(block.content),
          }),
        ];
    }
  });
}

const STATUS_NOTE: Record<string, string> = {
  unanswered: "Not answered yet",
  drafted: "Draft: read it and approve it",
  "needs-review": "Draft: needs your input",
};

function workingNote(item: ResponseQuestion): Paragraph[] {
  const notes = [
    STATUS_NOTE[item.answer_status],
    item.word_limit
      ? `${countWords(item.ai_draft ?? "")} of ${item.word_limit} words`
      : null,
  ].filter(Boolean);
  if (notes.length === 0) return [];
  const over =
    item.word_limit && countWords(item.ai_draft ?? "") > item.word_limit;
  return [
    para(
      notes.join("  |  "),
      { bold: true, size: 17, color: over ? "B42318" : "9A6200" },
      { spacing: { after: 100 }, keepNext: true },
    ),
  ];
}

function questionBlocks(
  item: ResponseQuestion,
  number: string | null,
  forBuyer: boolean,
): Child[] {
  // A preset heading is ours, so repeating it as the buyer's question is noise.
  const asked = item.source_document !== PRESET_SOURCE;
  return [
    ...(asked
      ? [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [
              ...(number ? [run(`${number}  `, { color: TILE })] : []),
              run(item.question_text),
            ],
          }),
        ]
      : []),
    ...(forBuyer ? [] : workingNote(item)),
    ...(item.ai_draft?.trim()
      ? answerBlocks(item.ai_draft)
      : [para("[Answer to be written]", { color: MUTED })]),
  ];
}

function requirementsTable(
  items: ResponseQuestion[],
  forBuyer: boolean,
): Child[] {
  return dataTable(
    ["You asked for", "Our answer"].map(parseInline),
    items.map((item) => [
      [{ text: item.question_text, style: "plain" }],
      [
        ...parseAnswer(item.ai_draft ?? "To be confirmed").flatMap(
          (block, i): Inline[] => {
            const parts =
              block.type === "list"
                ? block.items
                : block.type === "table"
                  ? block.rows.map((row) => row.flat())
                  : [block.content];
            return parts.flatMap((part, j): Inline[] => [
              ...(i + j > 0 ? [{ text: " ", style: "plain" } as const] : []),
              ...part,
            ]);
          },
        ),
        ...(!forBuyer && STATUS_NOTE[item.answer_status]
          ? [
              {
                text: ` (${STATUS_NOTE[item.answer_status]})`,
                style: "bold",
              } as const,
            ]
          : []),
      ],
    ]),
    shares([2, 3]),
  );
}

function sectionBlocks(
  section: { label: string; items: ResponseQuestion[] },
  index: number,
  opts: { heading: boolean; newPage: boolean; forBuyer: boolean },
): Child[] {
  const out: Child[] = [];
  if (opts.heading) {
    out.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        keepNext: true,
        ...(opts.newPage ? { pageBreakBefore: true } : {}),
        children: [
          new BookmarkStart(anchor(index), index + 1),
          run(`${index + 1}  `, { color: TILE }),
          run(section.label),
          new BookmarkEnd(index + 1),
        ],
      }),
    );
  }

  const questions = section.items.filter(
    (i) => i.question_class === "question",
  ).length;
  let q = 0;
  for (let i = 0; i < section.items.length; i++) {
    const item = section.items[i];
    if (item.question_class === "guidance") {
      out.push(
        new Paragraph({
          shading: fill("FFF7E0"),
          children: [
            run("From the buyer: ", { bold: true, size: 19, color: "7A4B00" }),
            run(item.question_text, { size: 19, color: "7A4B00" }),
          ],
        }),
      );
    } else if (item.question_class === "requirement") {
      const group = [item];
      while (section.items[i + 1]?.question_class === "requirement") {
        group.push(section.items[++i]);
      }
      out.push(...requirementsTable(group, opts.forBuyer));
    } else {
      q++;
      const number = opts.heading
        ? questions > 1
          ? `${index + 1}.${q}`
          : null
        : String(q);
      out.push(...questionBlocks(item, number, opts.forBuyer));
    }
  }
  return out;
}

// ── Appendices for the working copy ───────────────────────────────────────────

function appendixHeading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: true,
    children: [run(text)],
  });
}

function summaryAppendix(
  sections: { label: string; items: ResponseQuestion[] }[],
): Child[] {
  const answered = (i: ResponseQuestion) =>
    Boolean(i.ai_draft) && i.answer_status !== "unanswered";
  const rows = sections.map(({ label, items }) => {
    const toAnswer = items.filter((i) => i.question_class !== "guidance");
    return {
      label,
      total: toAnswer.length,
      answered: toAnswer.filter(answered).length,
      approved: toAnswer.filter((i) => i.answer_status === "approved").length,
    };
  });
  const sum = (key: "total" | "answered" | "approved") =>
    rows.reduce((n, row) => n + row[key], 0);
  return [
    appendixHeading("Response Summary"),
    para(
      `${sum("answered")} of ${sum("total")} answers drafted, ${sum("approved")} approved.`,
      {},
    ),
    ...textTable(
      ["Section", "To answer", "Drafted", "Approved"],
      rows.map((r) => [
        r.label,
        String(r.total),
        String(r.answered),
        String(r.approved),
      ]),
      [5, 2, 2, 2],
    ),
  ];
}

const COVERAGE_LABELS: Record<string, string> = {
  covered: "Covered",
  partial: "Expiring",
  missing: "Missing",
  expired: "Expired",
};

function gapReportSection(report: ExportGapReport): Child[] {
  return [
    appendixHeading("Evidence gaps"),
    para(
      `${report.client_name}: ${report.coverage_score}% covered. ${report.covered} covered, ${report.partial} expiring, ${report.missing} missing, ${report.expired} expired.`,
      {},
    ),
    ...textTable(
      ["Requirement", "Section", "Status", "What to do"],
      report.results.map((r) => [
        r.question_text,
        r.section_ref ?? "General",
        COVERAGE_LABELS[r.coverage] ?? r.coverage,
        r.gap_note,
      ]),
      [40, 18, 14, 28],
    ),
  ];
}

// ── Main export function ───────────────────────────────────────────────────────

const heading = (size: number, before: number, after: number) => ({
  run: { font: FONT, size, bold: true, color: INK },
  paragraph: {
    spacing: { before, after, ...lines(1.1) },
    keepNext: true,
  },
});

export async function generateResponseDocx(
  opportunity: ResponseOpportunity,
  orgName: string,
  questions: ResponseQuestion[],
  gapReport?: ExportGapReport | null,
  /** The version to send. Leaves out notes, counts, drafts' labels and reports. */
  forBuyer = false,
  coverFacts: CoverFact[] = [],
): Promise<ArrayBuffer> {
  const sorted = [...questions].sort(
    (a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity) || 0,
  );

  const sectionMap = new Map<string, ResponseQuestion[]>();
  for (const q of sorted) {
    if (forBuyer && q.question_class === "guidance") continue;
    const key = q.section_ref ?? "General";
    sectionMap.set(key, [...(sectionMap.get(key) ?? []), q]);
  }
  const sections = [...sectionMap].map(([label, items]) => ({ label, items }));

  const showHeadings = sections.length > 1;
  const showContents = sections.length > 3;
  const body: Child[] = [
    ...cover(orgName, opportunity, coverFacts, forBuyer),
    ...(showContents ? contents(sections.map((s) => s.label)) : []),
    ...(showHeadings
      ? []
      : [new Paragraph({ pageBreakBefore: true, children: [] })]),
    ...sections.flatMap((section, i) =>
      sectionBlocks(section, i, {
        heading: showHeadings,
        newPage: i === 0 && !showContents,
        forBuyer,
      }),
    ),
    ...(forBuyer ? [] : summaryAppendix(sections)),
    ...(!forBuyer && gapReport && gapReport.results.length > 0
      ? gapReportSection(gapReport)
      : []),
  ];

  const list = (reference: string, format: "bullet" | "decimal") => ({
    reference,
    levels: [
      {
        level: 0,
        format: format === "bullet" ? LevelFormat.BULLET : LevelFormat.DECIMAL,
        text: format === "bullet" ? "\u2022" : "%1.",
        alignment: AlignmentType.LEFT,
        style: {
          run: { font: FONT, color: TILE, bold: true },
          paragraph: { indent: { left: 400, hanging: 280 } },
        },
      },
    ],
  });

  const doc = new Document({
    creator: orgName,
    title: `Response: ${opportunity.title}`,
    description: `Tender response prepared by ${orgName}`,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: TEXT },
          paragraph: { spacing: { after: 140, ...lines(1.2) } },
        },
        title: heading(60, 0, 200),
        heading1: heading(36, 560, 180),
        heading2: heading(24, 320, 120),
        heading3: heading(23, 240, 80),
      },
    },
    numbering: {
      config: [list("bullets", "bullet"), list("steps", "decimal")],
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            margin: {
              top: MARGIN,
              bottom: MARGIN,
              left: MARGIN,
              right: MARGIN,
            },
          },
        },
        footers: {
          first: new Footer({ children: [new Paragraph({ children: [] })] }),
          default: new Footer({
            children: [
              new Paragraph({
                tabStops: [{ type: TabStopType.RIGHT, position: WIDTH }],
                spacing: { after: 0 },
                children: [
                  run(orgName, { size: 17, color: MUTED }),
                  new TextRun({
                    size: 17,
                    color: MUTED,
                    children: ["\t", PageNumber.CURRENT],
                  }),
                ],
              }),
            ],
          }),
        },
        children: body,
      },
    ],
  });

  // Word has refused files whose ZIP lists its folders when they are opened from
  // a cloud drive, which is how a phone opens them. The library adds them.
  const zip = await JSZip.loadAsync(await Packer.toArrayBuffer(doc));
  const clean = new JSZip();
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue;
    clean.file(file.name, await file.async("uint8array"), {
      createFolders: false,
    });
  }
  return clean.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
