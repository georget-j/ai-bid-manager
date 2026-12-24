// The Word file of a quote. A small job fits on two pages, with a third of forms
// for a homeowner. The rules about cancelling are explained in docs/JOB_PAPERWORK.md.

import {
  AlignmentType,
  BorderStyle,
  HeadingLevel,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  WidthType,
} from "docx";
import { INK, type DocTheme } from "@/lib/brand";
import {
  buildDocx,
  fill,
  MUTED,
  NO_BORDERS,
  para,
  RULE,
  run,
  shares,
  signLines,
  textTable,
  WIDTH,
  type Child,
} from "@/lib/docx-kit";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { insuranceRows } from "@/lib/profile-facts";
import {
  filledLines,
  money,
  parsePence,
  totals,
  type Quote,
} from "@/lib/quote";

const heading = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    children: [run(text)],
  });

const textLines = (text: string) =>
  text
    .split(/\n+/)
    .map((line) => line.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean);

/** One thing on its own is a sentence. More are a list. */
function points(text: string): Child[] {
  const lines = textLines(text);
  if (lines.length === 1) return [new Paragraph({ children: [run(lines[0])] })];
  return lines.map(
    (line) =>
      new Paragraph({
        numbering: { reference: "bullets", level: 0 },
        spacing: { after: 80 },
        children: [run(line)],
      }),
  );
}

export function firmAddress(profile: OrganisationProfileRow): string {
  const a = profile.registered_address;
  return [a?.line1, a?.line2, a?.city, a?.postcode].filter(Boolean).join(", ");
}

const longDate = (date: Date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });

function priceTable(theme: DocTheme, quote: Quote): Child[] {
  const widths = shares([4, 1]);
  const { net, vat, total } = totals(quote);
  const line = { style: BorderStyle.SINGLE, size: 4, color: RULE };
  const row = (
    what: string,
    amount: string,
    look: "line" | "sum" | "total" = "line",
  ) =>
    new TableRow({
      cantSplit: true,
      children: [what, amount].map(
        (text, c) =>
          new TableCell({
            width: { size: widths[c], type: WidthType.DXA },
            margins: { top: 110, bottom: 110, left: 140, right: 140 },
            shading: look === "total" ? fill(theme.panel) : undefined,
            children: [
              para(
                text,
                look === "total"
                  ? { bold: true, size: 26, color: theme.onPanel }
                  : { color: look === "sum" ? MUTED : INK },
                {
                  spacing: { after: 0 },
                  alignment: c === 1 ? AlignmentType.RIGHT : undefined,
                  // The total stays with the line above it.
                  keepNext: look !== "total",
                },
              ),
            ],
          }),
      ),
    });

  const rated = Number(quote.vat) > 0;
  return [
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, top: line, insideHorizontal: line },
      rows: [
        ...filledLines(quote).map((l) =>
          row(l.what, money(parsePence(l.amount) ?? 0)),
        ),
        ...(rated
          ? [
              row("Before VAT", money(net), "sum"),
              row(`VAT at ${quote.vat}%`, money(vat), "sum"),
            ]
          : []),
        row(rated ? "Total, including VAT" : "Total", money(total), "total"),
      ],
    }),
    new Paragraph({ spacing: { after: 60 }, children: [] }),
    ...(quote.vat === "reverse"
      ? [
          new Paragraph({
            children: [
              run(
                "The VAT reverse charge applies. The price is without VAT, and you account for the VAT to HMRC.",
              ),
            ],
          }),
        ]
      : quote.vat === "none"
        ? [
            new Paragraph({
              children: [
                run("We are not registered for VAT, so none is added."),
              ],
            }),
          ]
        : quote.vat === "0"
          ? [new Paragraph({ children: [run("VAT is charged at 0%.")] })]
          : []),
  ];
}

/** What a homeowner must be told about changing their mind. */
function cancelling(quote: Quote, firm: string, address: string): Child[] {
  const say = (text: string) => new Paragraph({ children: [run(text)] });
  if (quote.customer_kind === "home_urgent") {
    return [
      heading("Cancelling"),
      say(
        "You asked us to come and do an urgent repair, so the usual 14-day right to cancel doesn’t apply to that repair. It does apply to any other work or goods we supply.",
      ),
    ];
  }
  if (quote.customer_kind !== "home") return [];
  return [
    heading("Your right to cancel"),
    say(
      "You can cancel within 14 days of accepting this quote, without giving a reason. If we supply materials, you have until 14 days after you receive them. Tell us clearly in writing before the time runs out. You can use the form at the end, but you don’t have to.",
    ),
    say(
      "If you cancel, we’ll pay back what you’ve paid within 14 days of you telling us, by the same method you used. We may wait until we have back any materials you’ve been given.",
    ),
    say(
      "We won’t start in the first 14 days unless you ask us to in writing. If you ask us to start and then cancel, you pay for the work done up to then. Once we’ve finished work you asked us to start early, you can no longer cancel it.",
    ),
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      pageBreakBefore: true,
      children: [run("Forms for you to use")],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      children: [run("Start before the 14 days are up")],
    }),
    new Paragraph({
      keepNext: true,
      children: [
        run(
          "Only sign this if you want us to start early. “Please start the work during the cancellation period. I understand that I must pay for the work done if I cancel, and that I lose the right to cancel once the work is finished.”",
        ),
      ],
    }),
    signLines([
      ["Name", ""],
      ["Signed", ""],
      ["Date", ""],
    ]),
    new Paragraph({ spacing: { after: 200 }, children: [] }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      children: [run("Cancel the contract")],
    }),
    new Paragraph({
      keepNext: true,
      children: [
        run(
          `Only send this if you want to cancel. To ${[firm, address, quote.contact].filter(Boolean).join(", ")}: “I give notice that I cancel my contract for the work and goods in this quote.”`,
        ),
      ],
    }),
    signLines([
      ["Accepted on", ""],
      ["Name", ""],
      ["Address", ""],
      ["Signed", ""],
      ["Date", ""],
    ]),
  ];
}

export async function generateQuoteDocx({
  job,
  quote,
  profile,
  theme,
  now = new Date(),
}: {
  /** What the firm called the job. */
  job: string;
  quote: Quote;
  profile: OrganisationProfileRow;
  theme: DocTheme;
  now?: Date;
}): Promise<ArrayBuffer> {
  const firm = profile.name.trim();
  const address = firmAddress(profile);
  const insurance = insuranceRows(profile, now);
  const until = new Date(now.getTime() + quote.valid_days * 86_400_000);
  const facts: [string, string | null | undefined][] = [
    ["For", quote.customer],
    ["Where", quote.address],
    ["Date", longDate(now)],
    ["Open until", longDate(until)],
    ["From", [firm, address].filter(Boolean).join(", ")],
    ["Contact", quote.contact],
    ["Company number", profile.company_number],
    ["VAT number", quote.vat === "none" ? null : profile.vat_number],
  ];

  return buildDocx(theme, {
    firm,
    title: `Quote: ${job}`,
    description: `Quote from ${firm}`,
    firstPageSame: true,
    children: [
      para("Quote", { bold: true, color: theme.accent, size: 22 }),
      para(
        job,
        { size: job.length > 50 ? 36 : 44 },
        { style: "Title", spacing: { after: 200 } },
      ),
      ...facts.flatMap(([label, value]) =>
        value
          ? [
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  run(`${label}:  `, { color: MUTED }),
                  run(value, { color: INK }),
                ],
              }),
            ]
          : [],
      ),
      heading("What we’ll do"),
      ...points(quote.scope),
      heading("The price"),
      ...priceTable(theme, quote),
      ...(quote.not_included.trim()
        ? [
            heading("Not included"),
            ...points(quote.not_included),
            new Paragraph({
              children: [
                run(
                  "If any of this turns out to be needed, we’ll give you a price and get your agreement in writing before we do it.",
                ),
              ],
            }),
          ]
        : []),
      ...(quote.start.trim() ? [heading("When"), ...points(quote.start)] : []),
      ...(quote.payment.trim()
        ? [heading("Paying us"), ...points(quote.payment)]
        : []),
      ...(quote.guarantee.trim()
        ? [heading("Our guarantee"), ...points(quote.guarantee)]
        : []),
      ...(insurance.length > 0
        ? [
            heading("Our insurance"),
            ...textTable(
              theme,
              ["Cover", "Amount", "Insurer and policy", "Valid until"],
              insurance,
              [4, 3, 4, 3],
            ),
          ]
        : []),
      heading("To accept"),
      new Paragraph({
        keepNext: true,
        children: [
          run(
            `Sign below or reply in writing by ${longDate(until)}. We’ll agree any change to the work or the price with you in writing first.`,
          ),
        ],
      }),
      signLines([
        ["Name", ""],
        ["Signed", ""],
        ["Date", ""],
      ]),
      ...cancelling(quote, firm, address),
    ],
  });
}
