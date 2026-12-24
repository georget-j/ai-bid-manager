// A short quote for a small job: what we'll do, the price, and what isn't included.
// The firm types every word and every figure. Safe to import from both server and
// client code. The Word file is made in lib/quote-docx.ts.

import * as z from "zod";
import type { OwnJobKind } from "@/lib/own-jobs";

export const VAT_CHOICES = [
  { value: "20", label: "Add 20% VAT" },
  { value: "5", label: "Add 5% VAT" },
  { value: "0", label: "0% VAT" },
  { value: "reverse", label: "Reverse charge: they pay the VAT to HMRC" },
  { value: "none", label: "We're not VAT registered" },
] as const;

/** Decides whether the customer has a right to cancel, so there is no default. */
export const CUSTOMER_CHOICES = [
  { value: "home", label: "A homeowner" },
  { value: "home_urgent", label: "A homeowner with an urgent repair" },
  { value: "business", label: "A business, landlord or public body" },
] as const;

export const NOT_INCLUDED_IDEAS = [
  "Scaffolding",
  "Replacing rotten timber found once the roof is open",
  "Removing asbestos",
  "Building control fees",
  "Decorating inside",
];

export const MAX_LINES = 20;
export const VALID_DAYS = [14, 30, 60, 90] as const;

/** "£1,250.50" in pence. Null when empty, NaN when it can't be read. */
export function parsePence(typed: string): number | null {
  const text = typed.replace(/[£,\s]/g, "");
  if (!text) return null;
  if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(text)) return NaN;
  return Math.round(Number(text) * 100);
}

/** "£1,250.00" */
export function money(pence: number): string {
  return (pence / 100).toLocaleString("en-GB", {
    style: "currency",
    currency: "GBP",
  });
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-GB")} characters.`);

export const QuoteSchema = z.object({
  customer: text(200),
  address: text(300),
  customer_kind: z.enum(["", "home", "home_urgent", "business"]),
  scope: text(5000),
  lines: z
    .array(
      z.object({
        what: text(300),
        amount: text(30).refine(
          (a) => !Number.isNaN(parsePence(a)),
          "Write each price as a number, such as 1,250.",
        ),
      }),
    )
    .max(MAX_LINES),
  vat: z.enum(["", "20", "5", "0", "reverse", "none"]),
  not_included: text(3000),
  start: text(200),
  payment: text(500),
  guarantee: text(500),
  valid_days: z.union(VALID_DAYS.map((d) => z.literal(d))),
  contact: text(300),
});

export type Quote = z.infer<typeof QuoteSchema>;

/** What a new quote starts with, from the job, the firm and its last quote. */
export function startQuote({
  job,
  vatNumber,
  last,
}: {
  job: { buyer: string; place: string; kind: OwnJobKind };
  vatNumber: string | null;
  last: Quote | null;
}): Quote {
  return {
    customer: job.buyer,
    address: job.place,
    customer_kind: job.kind === "client" ? "" : "business",
    scope: "",
    lines: [{ what: "", amount: "" }],
    vat: vatNumber ? "20" : last?.vat === "none" ? "none" : "",
    not_included: "",
    start: "",
    payment: last?.payment ?? "",
    guarantee: last?.guarantee ?? "",
    valid_days: last?.valid_days ?? 30,
    contact: last?.contact ?? "",
  };
}

export function totals(quote: Pick<Quote, "lines" | "vat">) {
  const net = quote.lines.reduce(
    (sum, line) => sum + (parsePence(line.amount) || 0),
    0,
  );
  const vat = Math.round((net * (Number(quote.vat) || 0)) / 100);
  return { net, vat, total: net + vat };
}

/** Lines the firm has put something in. */
export function filledLines(quote: Pick<Quote, "lines">) {
  return quote.lines.filter((l) => l.what.trim() || l.amount.trim());
}

/** What to finish before it can go to the customer. */
export function quoteGaps(quote: Quote): string[] {
  const lines = filledLines(quote);
  const priced = lines.every(
    (l) => l.what.trim() && Number.isFinite(parsePence(l.amount) ?? NaN),
  );
  return [
    !quote.customer.trim() && "Add who the quote is for.",
    !quote.customer_kind && "Say what kind of customer it is.",
    !quote.scope.trim() && "Say what you'll do.",
    (!lines.length || !priced || totals(quote).net <= 0) &&
      "Give each part of the price a name and an amount.",
    !quote.vat && "Choose what happens with VAT.",
    !quote.contact.trim() && "Add your phone number or email.",
  ].filter((gap): gap is string => Boolean(gap));
}
