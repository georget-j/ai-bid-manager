// The building blocks of the Word files a firm sends: tender responses and the
// supplier pack. Both share one look, set by the firm's branding (lib/brand.ts).
//
// The files have to hold up in Word, Google Docs and a phone's file preview, so
// they use real heading styles, Arial (on every device), tables with fixed
// widths, and no text boxes or fields that need updating. Check a change in all
// of them.

import {
  AlignmentType,
  BorderStyle,
  BookmarkEnd,
  BookmarkStart,
  Document,
  Footer,
  Header,
  HeadingLevel,
  HeightRule,
  ImageRun,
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
import { parseAnswer, parseInline, type Inline } from "@/lib/answer-format";
import { fitLogo, INK, type DocTheme, type Logo } from "@/lib/brand";

/** A short fact for the cover, such as "Trading since" and "2009". */
export interface CoverFact {
  label: string;
  value: string;
}

const FONT = "Arial";
const TEXT = "2B3442";
export const MUTED = "667085";
export const RULE = "D9DDE3";
const PAPER = "F6F3EE";
const GAP_FILL = "FFE9A8";

/** A4 with 2 cm margins, in twentieths of a point. */
const MARGIN = 1134;
export const WIDTH = 11906 - MARGIN * 2;

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "auto" };
export const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};

export type Child = Paragraph | Table;

/** Line spacing. Without the rule spelled out, some viewers overlap the lines. */
const lines = (times: number) => ({
  line: Math.round(times * 240),
  lineRule: LineRuleType.AUTO,
});

export function run(text: string, opts: Omit<IRunOptions, "text"> = {}) {
  return new TextRun({ text, ...opts });
}

export function para(
  text: string,
  run_: IRunOptions,
  opts: IParagraphOptions = {},
) {
  return new Paragraph({ ...opts, children: [run(text, run_)] });
}

export function inline(content: Inline[], opts: IRunOptions = {}): TextRun[] {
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

export function fill(color: string) {
  return { type: ShadingType.CLEAR, color: "auto", fill: color };
}

export function shares(parts: number[], total = WIDTH): number[] {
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

export function dataTable(
  theme: DocTheme,
  header: Inline[][],
  rows: Inline[][][],
  widths = columnWidths([header, ...rows]),
): Child[] {
  const line = { style: BorderStyle.SINGLE, size: 4, color: RULE };
  const cell = (content: Inline[], c: number, head: boolean) =>
    new TableCell({
      width: { size: widths[c], type: WidthType.DXA },
      margins: { top: 100, bottom: 100, left: 120, right: 120 },
      shading: head ? fill(theme.panel) : undefined,
      children: [
        new Paragraph({
          spacing: { before: 0, after: 0, ...lines(1.1) },
          keepNext: head,
          children: inline(content, {
            size: 18,
            ...(head
              ? { bold: true, color: theme.onPanel }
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

export const textTable = (
  theme: DocTheme,
  header: string[],
  rows: string[][],
  parts: number[],
) =>
  dataTable(
    theme,
    header.map(parseInline),
    rows.map((row) => row.map(parseInline)),
    shares(parts),
  );

// ── Cover and contents ────────────────────────────────────────────────────────

/** The firm's logo, scaled to fit a box measured in pixels at 96 per inch. */
function logoImage(logo: Logo, maxWidth: number, maxHeight: number) {
  return new ImageRun({
    type: "png",
    data: logo.png,
    transformation: fitLogo(logo, maxWidth, maxHeight),
    altText: { name: "Logo", title: "Logo", description: "Company logo" },
  });
}

export function cover(
  theme: DocTheme,
  opts: {
    firm: string;
    /** The small line above the title. */
    kicker: string;
    title: string;
    subtitle?: string | null;
    facts: CoverFact[];
    /** Label and value pairs under the panel, after the firm and the date. */
    details?: [string, string][];
  },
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
          shading: fill(theme.panel),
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
  // Logos are drawn for a white page, so one sits above the panel, not on it.
  const logo = theme.logo
    ? [
        new Paragraph({
          spacing: { after: 360 },
          children: [logoImage(theme.logo, 260, 90)],
        }),
      ]
    : [];

  return [
    ...logo,
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: [WIDTH],
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [
        panel(
          // The title may already be the firm's name.
          [
            para(opts.title === opts.firm ? "" : opts.firm, {
              bold: true,
              size: 26,
              color: theme.onPanel,
            }),
          ],
          theme.logo ? 1600 : 3000,
          false,
        ),
        panel(
          [
            para(
              opts.kicker,
              { bold: true, size: 22, color: theme.kicker },
              { spacing: { after: 160 } },
            ),
            para(
              opts.title,
              {
                bold: true,
                size: opts.title.length > 70 ? 44 : 60,
                color: theme.onPanel,
              },
              { style: "Title", spacing: { after: 200 } },
            ),
            ...(opts.subtitle
              ? [para(opts.subtitle, { size: 26, color: theme.onPanelSoft })]
              : []),
          ],
          theme.logo ? 6800 : 7400,
          true,
        ),
      ],
    }),
    new Paragraph({ spacing: { after: 240 }, children: [] }),
    ...(opts.facts.length > 0 ? [factGrid(opts.facts)] : []),
    new Paragraph({ spacing: { after: 200 }, children: [] }),
    detail("Prepared by", opts.firm),
    detail("Date", today),
    ...(opts.details ?? []).map(([label, value]) => detail(label, value)),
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

export function contents(theme: DocTheme, labels: string[]): Child[] {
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
                run(`${i + 1}\t`, { bold: true, color: theme.accent }),
                run(label, { color: INK }),
              ],
            }),
          ],
        }),
    ),
  ];
}

/** A numbered heading that the contents page links to. */
export function sectionHeading(
  theme: DocTheme,
  label: string,
  index: number,
  newPage: boolean,
): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    keepNext: true,
    ...(newPage ? { pageBreakBefore: true } : {}),
    children: [
      new BookmarkStart(anchor(index), index + 1),
      run(`${index + 1}  `, { color: theme.accent }),
      run(label),
      new BookmarkEnd(index + 1),
    ],
  });
}

// ── Text ──────────────────────────────────────────────────────────────────────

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

export function answerBlocks(theme: DocTheme, text: string): Child[] {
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
                color: theme.accent,
                space: 12,
              },
            },
            children: quoteRuns(block.content),
          }),
        ];
      case "table":
        return dataTable(theme, block.header, block.rows);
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

/**
 * Label and value pairs with a line to write on. An empty value is left for a pen
 * or a typed name: we never sign for anyone.
 */
export function signLines(rows: [string, string][]): Table {
  const widths = shares([1, 4]);
  const line = { style: BorderStyle.SINGLE, size: 4, color: "98A1AF" };
  // Kept together, so a signature never sits alone on a page.
  return new Table({
    width: { size: WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: rows.map(
      (row, r) =>
        new TableRow({
          cantSplit: true,
          height: { value: 520, rule: HeightRule.ATLEAST },
          children: row.map(
            (text, c) =>
              new TableCell({
                width: { size: widths[c], type: WidthType.DXA },
                verticalAlign: VerticalAlign.BOTTOM,
                margins: { top: 80, bottom: 60, left: 0, right: 120 },
                borders: {
                  top: NO_BORDER,
                  left: NO_BORDER,
                  right: NO_BORDER,
                  bottom: c === 1 ? line : NO_BORDER,
                },
                children: [
                  para(
                    text,
                    c === 0 ? { color: MUTED, size: 19 } : { bold: true },
                    { spacing: { after: 0 }, keepNext: r < rows.length - 1 },
                  ),
                ],
              }),
          ),
        }),
    ),
  });
}

// ── The file ──────────────────────────────────────────────────────────────────

const heading = (size: number, before: number, after: number) => ({
  run: { font: FONT, size, bold: true, color: INK },
  paragraph: {
    spacing: { before, after, ...lines(1.1) },
    keepNext: true,
  },
});

export async function buildDocx(
  theme: DocTheme,
  {
    firm,
    title,
    description,
    children,
    firstPageSame = false,
  }: {
    firm: string;
    title: string;
    description: string;
    children: Child[];
    /** For a file with no cover: the first page gets the logo and footer too. */
    firstPageSame?: boolean;
  },
): Promise<ArrayBuffer> {
  const list = (reference: string, format: "bullet" | "decimal") => ({
    reference,
    levels: [
      {
        level: 0,
        format: format === "bullet" ? LevelFormat.BULLET : LevelFormat.DECIMAL,
        text: format === "bullet" ? "\u2022" : "%1.",
        alignment: AlignmentType.LEFT,
        style: {
          run: { font: FONT, color: theme.accent, bold: true },
          paragraph: { indent: { left: 400, hanging: 280 } },
        },
      },
    ],
  });

  const doc = new Document({
    creator: firm,
    title,
    description,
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
          titlePage: !firstPageSame,
          page: {
            margin: {
              top: MARGIN,
              bottom: MARGIN,
              left: MARGIN,
              right: MARGIN,
            },
          },
        },
        ...(theme.logo
          ? {
              headers: {
                first: new Header({
                  children: [new Paragraph({ children: [] })],
                }),
                default: new Header({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { after: 120 },
                      children: [logoImage(theme.logo, 110, 30)],
                    }),
                  ],
                }),
              },
            }
          : {}),
        footers: {
          first: new Footer({ children: [new Paragraph({ children: [] })] }),
          default: new Footer({
            children: [
              new Paragraph({
                tabStops: [{ type: TabStopType.RIGHT, position: WIDTH }],
                spacing: { after: 0 },
                children: [
                  run(firm, { size: 17, color: MUTED }),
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
        children,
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
