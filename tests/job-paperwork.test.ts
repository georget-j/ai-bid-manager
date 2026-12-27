/**
 * The quote and safety plan for a job. The sums are right, a homeowner is told they
 * can cancel, no danger is left open, and only what was ticked reaches the file.
 */

import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { brandTheme } from "@/lib/brand";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import {
  money,
  parsePence,
  quoteGaps,
  QuoteSchema,
  startQuote,
  totals,
  type Quote,
} from "@/lib/quote";
import { generateQuoteDocx } from "@/lib/quote-docx";
import {
  copyTicks,
  DANGERS,
  dangersFor,
  EMPTY_PLAN,
  planGaps,
  RUNNING,
  SafetyPlanSchema,
  STEPS,
  type SafetyPlan,
} from "@/lib/safety-plan";
import { jobSafetyBody, type SafetyBody } from "@/lib/safety-body";
import { generateSafetyPlanDocx } from "@/lib/safety-plan-docx";

const mocks = vi.hoisted(() => ({
  org: vi.fn(),
  job: vi.fn(),
  started: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/org", () => ({ getRequestOrgId: mocks.org }));
vi.mock("@/lib/procurement/data", () => ({
  getOpportunity: mocks.job,
  markBidStarted: mocks.started,
}));
vi.mock("@/lib/job-paperwork", () => ({ saveJobPaperwork: mocks.save }));

const PROFILE = {
  name: "Mercer Roofing",
  vat_number: "GB123",
  registered_address: { line1: "1 High St", city: "Bootle" },
  insurance: { public_liability: 2_000_000 },
} as unknown as OrganisationProfileRow;

const QUOTE: Quote = {
  customer: "Mrs Ellis",
  address: "4 Mill Lane, Bootle",
  customer_kind: "home",
  scope: "Replace 12 slates\n- Reseal the flashing",
  lines: [
    { what: "Labour", amount: "£1,250.50" },
    { what: "Slates", amount: "99.99" },
    { what: "", amount: "" },
  ],
  vat: "20",
  not_included: "Scaffolding",
  start: "",
  payment: "",
  guarantee: "",
  valid_days: 30,
  contact: "07700 900123",
};

const PLAN: SafetyPlan = {
  ...EMPTY_PLAN,
  work: ["repair"],
  in_charge: "Dave Mercer",
  start_date: "2027-01-18",
  toilets: "Customer's",
  hospital: "Aintree",
  controls: ["edge-short", "through-assume", "ladders-tied", "falling-area"],
  not_here: ["asbestos", "electric"],
  steps: ["step-finish", "step-brief"],
};

async function textOf(file: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(file);
  const xml = await zip.file("word/document.xml")!.async("string");
  return xml
    .replace(/<[^>]+>/g, " ")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}
const quoteText = (part: Partial<Quote> = {}) =>
  generateQuoteDocx({
    job: "Slipped slates",
    quote: { ...QUOTE, ...part },
    profile: PROFILE,
    theme: brandTheme(null),
    now: new Date("2026-12-24T10:00:00Z"),
  }).then(textOf);
const planText = (
  plan: SafetyPlan,
  kind: "client" | "contractor" = "client",
  safetyBody: SafetyBody = "the Health and Safety Executive",
) =>
  generateSafetyPlanDocx({
    job: {
      title: "Slipped slates",
      customer: "Mrs Ellis",
      place: null,
      contact: null,
      kind,
      safetyBody,
    },
    plan,
    firm: "Mercer Roofing",
    theme: brandTheme(null),
  }).then(textOf);

describe("the quote", () => {
  it("reads prices to the penny and adds the VAT", () => {
    expect(parsePence("£1,250.50")).toBe(125050);
    expect(parsePence("-50")).toBe(-5000);
    expect(parsePence(" ")).toBeNull();
    for (const bad of ["about 50", "1.234", "£"])
      expect(parsePence(bad) || 0).toBe(0);
    expect(totals(QUOTE)).toEqual({ net: 135049, vat: 27010, total: 162059 });
    expect(money(162059)).toBe("£1,620.59");
    expect(totals({ ...QUOTE, vat: "reverse" }).vat).toBe(0);
  });

  it("isn't ready until the price, VAT and customer are clear", () => {
    expect(quoteGaps(QUOTE)).toEqual([]);
    const blank = startQuote({
      job: { buyer: "", place: "", kind: "client" },
      vatNumber: null,
      last: null,
    });
    expect(quoteGaps(blank)).toHaveLength(6);
    const price = "Give each part of the price a name and an amount.";
    for (const line of [
      { what: "Labour", amount: "" },
      { what: "", amount: "50" },
      { what: "Discount", amount: "-9999" },
    ]) {
      expect(quoteGaps({ ...QUOTE, lines: [...QUOTE.lines, line] })).toEqual([
        price,
      ]);
    }
  });

  it("starts from the last one, but never with its customer or price", () => {
    const next = startQuote({
      job: { buyer: "Marsh & Co", place: "Leeds", kind: "contractor" },
      vatNumber: "GB123",
      last: { ...QUOTE, payment: "On finishing" },
    });
    expect(next).toMatchObject({
      customer: "Marsh & Co",
      customer_kind: "business",
      payment: "On finishing",
      contact: "07700 900123",
      vat: "20",
      scope: "",
      lines: [{ what: "", amount: "" }],
    });
  });

  it("tells a homeowner how to cancel, and nobody else", async () => {
    const home = await quoteText();
    expect(home).toContain("Your right to cancel");
    expect(home).toContain("1 High St, Bootle, 07700 900123");
    expect(home).toContain("£1,620.59");
    expect(home).toContain("23 January 2027");
    expect(home).toContain("£2,000,000");
    expect(home).not.toMatch(/undefined|null|NaN/);

    expect(await quoteText({ customer_kind: "business" })).not.toMatch(
      /cancel/i,
    );
    const urgent = await quoteText({ customer_kind: "home_urgent" });
    expect(urgent).toContain("doesn’t apply to that repair");
    expect(urgent).not.toContain("Your right to cancel");
  });

  it("says who pays the VAT", async () => {
    expect(await quoteText({ vat: "reverse" })).toContain(
      "you account for the VAT to HMRC",
    );
    const none = await quoteText({ vat: "none" });
    expect(none).toContain("not registered for VAT");
    expect(none).not.toContain("GB123");
  });
});

describe("the safety plan", () => {
  it("has no id twice", () => {
    const ids = [...DANGERS, ...DANGERS.flatMap((d) => d.controls), ...RUNNING]
      .concat(STEPS as never[])
      .map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("isn't ready while a danger is open", () => {
    expect(planGaps(PLAN)).toEqual([]);
    expect(planGaps({ ...PLAN, not_here: ["asbestos"] })).toEqual([
      "Electricity: tick what you'll do about it.",
    ]);
    // Another kind of work brings its own dangers.
    expect(planGaps({ ...PLAN, work: ["repair", "lead"] }).join(" ")).toContain(
      "Lead:",
    );
  });

  it("won't let anyone rule out falling off the edge", () => {
    const saved = SafetyPlanSchema.parse({
      ...PLAN,
      not_here: ["edge", "asbestos", "electric"],
      controls: PLAN.controls.filter((id) => id !== "edge-short"),
    });
    expect(saved.not_here).not.toContain("edge");
    expect(planGaps(saved).join(" ")).toContain("Falling off the edge");
  });

  it("drops ids it doesn't know", () => {
    const saved = SafetyPlanSchema.parse({ ...PLAN, controls: ["x"] });
    expect(saved.controls).toEqual([]);
  });

  it("copies ticks from the last job, not what belongs to that job", () => {
    const next = copyTicks(EMPTY_PLAN, { ...PLAN, told: "Weak rafters" });
    expect(next.controls).toEqual(PLAN.controls);
    expect(next.in_charge).toBe("Dave Mercer");
    expect(next).toMatchObject({
      start_date: "",
      told: "",
      toilets: "",
      hospital: "",
      not_here: [],
    });
  });

  it("prints only what was ticked, with the steps in order", async () => {
    const text = await planText(PLAN);
    expect(text).toContain("Construction phase plan");
    expect(text).toContain("Monday, 18 January 2027");
    expect(text).toContain("proper roof ladder hooked over the ridge");
    expect(text).not.toContain("Asbestos");
    expect(text).not.toContain("guard rails and toe boards");
    expect(text.indexOf("Meet the customer")).toBeLessThan(
      text.indexOf("Check the work, clear up"),
    );
    expect(text).not.toMatch(/undefined|null|NaN|Invalid/);
    // Another kind of work is ticked: its danger shows even if not usual here.
    expect(
      dangersFor({ ...PLAN, controls: [...PLAN.controls, "alone-call"] }).map(
        (d) => d.id,
      ),
    ).toContain("alone");
  });

  it("is a method statement under a main contractor", async () => {
    const text = await planText(PLAN, "contractor");
    expect(text).toContain("Risk assessment and method statement");
    expect(text).not.toContain("Construction phase plan");
  });

  it("names the safety body where the job is", async () => {
    const belfast = { regions: ["Northern Ireland"], registered_address: null };
    const leeds = {
      regions: ["Yorkshire and the Humber"],
      registered_address: null,
    };
    const NI = "the Health and Safety Executive for Northern Ireland";
    expect(jobSafetyBody("12 Falls Road, Belfast BT12 4PD", leeds)).toBe(NI);
    expect(jobSafetyBody("Leeds, Yorkshire and the Humber", belfast)).toBe(
      "the Health and Safety Executive",
    );
    expect(jobSafetyBody(null, belfast)).toBe(NI);

    const plan = { ...PLAN, controls: [...PLAN.controls, "run-record"] };
    expect(await planText(plan, "client", NI)).toContain(`reported to ${NI}.`);
    expect(await planText(plan)).toContain(
      "reported to the Health and Safety Executive.",
    );
  });
});

describe("saving", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.org.mockResolvedValue("firm-a");
    mocks.job.mockResolvedValue({ id: "job" });
  });
  const put = async (body: unknown) => {
    const { PUT } =
      await import("@/app/api/opportunities/[id]/paperwork/route");
    const res = await PUT(
      new NextRequest("http://x/", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: "job" }) },
    );
    return {
      status: res.status,
      body: (await res.json()) as { error?: string },
    };
  };

  it("saves one of them for the firm asking, and leaves the other alone", async () => {
    expect((await put({ safety_plan: PLAN })).status).toBe(200);
    const [org, job, fields] = mocks.save.mock.calls[0];
    expect([org, job, Object.keys(fields)]).toEqual([
      "firm-a",
      "job",
      ["safety_plan"],
    ]);
    expect(mocks.started).not.toHaveBeenCalled();
    await put({ quote: QUOTE });
    expect(mocks.started).toHaveBeenCalledWith("job", "firm-a");
  });

  it("refuses strangers, other firms' jobs and prices it can't read", async () => {
    const bad = { ...QUOTE, lines: [{ what: "Labour", amount: "lots" }] };
    expect(QuoteSchema.safeParse(bad).success).toBe(false);
    expect(await put({ quote: bad })).toEqual({
      status: 400,
      body: { error: "Write each price as a number, such as 1,250." },
    });
    mocks.job.mockResolvedValue(null);
    expect((await put({ quote: QUOTE })).status).toBe(404);
    mocks.org.mockResolvedValue(null);
    expect((await put({ quote: QUOTE })).status).toBe(401);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
