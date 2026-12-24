// Jobs customers post themselves, for roofers to price. Safe to import from both
// server and client code. Reading and saving is in lib/posted-jobs-store.ts.

import * as z from "zod";
import { londonTimeToIso } from "@/lib/dates";
import { OWN_JOB_CPV, parseValue } from "@/lib/own-jobs";
import { regionOfPostcode } from "@/lib/procurement/places";
import { parsePence, totals, VAT_CHOICES } from "@/lib/quote";

/** source_name of the public row in opportunities. */
export const POSTED_JOB_SOURCE = "posted-job";

export const CUSTOMER_KINDS = [
  { key: "home", label: "A homeowner", by: "a homeowner" },
  { key: "landlord", label: "A landlord", by: "a landlord" },
  {
    key: "agent",
    label: "A managing agent, or a block of flats",
    by: "a managing agent",
  },
  { key: "church", label: "A church or place of worship", by: "a church" },
  { key: "school", label: "A school or college", by: "a school" },
  {
    key: "public",
    label: "A council or other public body",
    by: "a public body",
  },
  {
    key: "contractor",
    label: "A main contractor or builder",
    by: "a main contractor",
  },
  { key: "business", label: "Another business or charity", by: "a business" },
] as const;

export type CustomerKind = (typeof CUSTOMER_KINDS)[number]["key"];

const KIND_KEYS = CUSTOMER_KINDS.map((k) => k.key) as [
  CustomerKind,
  ...CustomerKind[],
];

/** "a managing agent", from the notice_type of the public row. */
export function postedBy(kind: string | null | undefined): string {
  return CUSTOMER_KINDS.find((k) => k.key === kind)?.by ?? "a customer";
}

/** These name themselves to roofers. Private people don't. */
export const isOrganisation = (kind: CustomerKind) =>
  kind !== "home" && kind !== "landlord";

/**
 * Schools must not open bids before the deadline, and public bodies treat every
 * bidder the same, so their prices stay hidden until then.
 */
export const isSealed = (kind: CustomerKind) =>
  kind === "school" || kind === "public";

// ── What roofers need to know, by customer ────────────────────────────────────

export interface Question {
  key: string;
  label: string;
  /** How the answer is headed for roofers. */
  fact: string;
  options: string[];
  hint?: string;
  required?: boolean;
  kinds: CustomerKind[];
}

const NOT_HOMES = KIND_KEYS.filter((k) => k !== "home");
export const LEASEHOLDERS = "leaseholders";

export const QUESTIONS: Question[] = [
  {
    key: "find_a_tender",
    label: "Is it on Find a Tender?",
    fact: "On Find a Tender",
    options: ["Yes", "It doesn't need to be"],
    hint: "Most public bodies must publish there before advertising a contract of £30,000 or more, including VAT, anywhere else.",
    required: true,
    kinds: ["public"],
  },
  {
    key: LEASEHOLDERS,
    label: "Will leaseholders pay towards it?",
    fact: "Leaseholders pay towards it",
    options: ["Yes", "No", "Not sure"],
    hint: "If any of them will pay more than £250, you usually have to consult them first and get at least two estimates.",
    kinds: ["agent", "landlord"],
  },
  {
    key: "occupied",
    label: "Will people be living there during the work?",
    fact: "People living there",
    options: ["Yes", "No"],
    kinds: ["landlord", "agent"],
  },
  {
    key: "when",
    label: "When can the work happen?",
    fact: "Working times",
    options: ["Any time", "School holidays only", "To agree"],
    kinds: ["school"],
  },
  {
    key: "permission",
    label: "Do you have permission for the work?",
    fact: "Church permission",
    options: ["Yes", "Applied for", "Not yet", "Not needed"],
    hint: "Such as a faculty, or your archdeacon's approval.",
    kinds: ["church"],
  },
  {
    key: "scaffold",
    label: "Who provides the scaffold?",
    fact: "Scaffold provided by",
    options: ["Us", "The roofer", "To agree"],
    kinds: ["contractor"],
  },
  {
    key: "pay",
    label: "When do you pay?",
    fact: "Pays",
    options: ["Within 14 days", "Within 30 days", "Later than 30 days"],
    kinds: ["contractor"],
  },
  {
    key: "retention",
    label: "Do you hold money back until defects are fixed?",
    fact: "Money held back (retention)",
    options: ["Yes", "No"],
    kinds: ["contractor"],
  },
  {
    key: "listed",
    label: "Is the building listed?",
    fact: "Listed building",
    options: ["Yes", "No", "Not sure"],
    kinds: [...KIND_KEYS],
  },
  {
    key: "asbestos",
    label: "Do you have an asbestos survey?",
    fact: "Asbestos survey",
    options: ["Yes", "No", "Not sure"],
    hint: "Add it with your files if you do. You have to give roofers what you know about the building's risks.",
    kinds: NOT_HOMES,
  },
];

export const questionsFor = (kind: CustomerKind) =>
  QUESTIONS.filter((q) => q.kinds.includes(kind));

export const ROOFS = ["Flat", "Slate or tile", "Metal sheet", "Not sure"];

/** Public liability cover to ask for, in pounds. */
export const COVER = [
  { value: 0, label: "Any" },
  { value: 1_000_000, label: "£1 million" },
  { value: 2_000_000, label: "£2 million" },
  { value: 5_000_000, label: "£5 million" },
  { value: 10_000_000, label: "£10 million" },
];

// ── The form ──────────────────────────────────────────────────────────────────

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-GB")} characters.`);

const DAY_MS = 86_400_000;
const MAX_DAYS = 90;

/** Prices are in by the end of the day the customer picks. */
export const closesAt = (date: string) => londonTimeToIso(date, "23:59");

export const isOver = (pricesBy: string) => Date.parse(pricesBy) < Date.now();

const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i;
const PHONE = /^\+?[\d\s()-]{10,20}$/;

const phone = z.string().trim().regex(PHONE, "Check the phone number.");
const email = z.string().trim().max(200).pipe(z.email("Check the email."));

interface Problem {
  field: string;
  message: string;
}

/** What depends on more than one answer. */
function crossChecks(job: {
  kind: CustomerKind | "";
  organisation: string;
  postcode: string;
  answers: Record<string, string>;
}): Problem[] {
  if (!job.kind) return [];
  const found: Problem[] = [];
  if (isOrganisation(job.kind) && !job.organisation.trim()) {
    found.push({
      field: "organisation",
      message: "Add your organisation's name.",
    });
  }
  if (!regionOfPostcode(job.postcode)) {
    found.push({ field: "postcode", message: "Check the postcode." });
  }
  for (const q of questionsFor(job.kind)) {
    const answer = job.answers[q.key];
    if (answer ? !q.options.includes(answer) : q.required) {
      found.push({ field: "answers", message: `Answer “${q.label}”` });
    }
  }
  return found;
}

export const PostedJobSchema = z
  .object({
    kind: z.enum(KIND_KEYS, "Say who you are."),
    title: text(120).min(5, "Give the job a short name."),
    work: text(5000).min(20, "Say a bit more about what needs doing."),
    roof: z.enum(["", ...ROOFS]),
    leaking: z.enum(["", "Yes", "No"]),
    town: text(80).min(2, "Add the town and county."),
    postcode: z.string().trim().regex(POSTCODE, "Check the postcode."),
    /** Only for the firms the customer shares it with. */
    address: text(300).min(3, "Add the address."),
    answers: z.record(z.string(), z.string()),
    prices_by: z.iso.date("Pick the date you want prices by."),
    start: text(120),
    budget: z.string().refine((v) => {
      const n = parseValue(v);
      return n === null || (n >= 0 && n < 1e9);
    }, "Write the budget as a number, such as 8,000."),
    cover: z.number().refine((n) => COVER.some((c) => c.value === n)),
    organisation: text(200),
    name: text(100).min(2, "Add your name."),
    phone,
    email,
  })
  .superRefine((job, ctx) => {
    for (const { field, message } of crossChecks(job)) {
      ctx.addIssue({ code: "custom", path: [field], message });
    }
  });

export type PostedJob = z.infer<typeof PostedJobSchema>;

/** Checked when posting, not when reading one back later. */
export function dateProblem(
  date: string,
  now: number = Date.now(),
): string | null {
  const closes = Date.parse(closesAt(date));
  if (closes < now + DAY_MS) return "Give roofers at least a day to reply.";
  if (closes > now + MAX_DAYS * DAY_MS)
    return `Pick a date in the next ${MAX_DAYS} days.`;
  return null;
}

export const EMPTY_POSTED_JOB: Omit<PostedJob, "kind"> & {
  kind: CustomerKind | "";
} = {
  kind: "",
  title: "",
  work: "",
  roof: "",
  leaking: "",
  town: "",
  postcode: "",
  address: "",
  answers: {},
  prices_by: "",
  start: "",
  budget: "",
  cover: 2_000_000,
  organisation: "",
  name: "",
  phone: "",
  email: "",
};

export type PostedJobForm = typeof EMPTY_POSTED_JOB;

/** The first thing to put right among these fields. */
export function firstProblem(
  form: PostedJobForm,
  fields: (keyof PostedJobForm)[],
): string | null {
  const parsed = PostedJobSchema.safeParse(form);
  const found: Problem[] = [
    ...(parsed.error?.issues ?? []).map((i) => ({
      field: String(i.path[0]),
      message: i.message,
    })),
    // The schema only gets to these once every field is filled in.
    ...crossChecks(form),
  ];
  const problem = found.find((p) => fields.some((f) => f === p.field));
  if (problem) return problem.message;
  return fields.includes("prices_by") ? dateProblem(form.prices_by) : null;
}

/** For someone posting another: who they are, not the last job. */
export function anotherJob(last: PostedJob): PostedJobForm {
  const { kind, cover, organisation, name, phone, email } = last;
  return {
    ...EMPTY_POSTED_JOB,
    kind,
    cover,
    organisation,
    name,
    phone,
    email,
  };
}

/** What roofers see besides the description. */
export function jobFacts(job: PostedJob): { label: string; value: string }[] {
  const cover = COVER.find((c) => c.value === job.cover && c.value > 0);
  return [
    { label: "Kind of roof", value: job.roof },
    { label: "Water getting in now", value: job.leaking },
    { label: "Wants it done", value: job.start },
    ...questionsFor(job.kind).map((q) => ({
      label: q.fact,
      value: job.answers[q.key] ?? "",
    })),
    {
      label: "Public liability cover needed",
      value: cover ? `At least ${cover.label}` : "",
    },
  ].filter((f) => f.value);
}

/** The public row. It must never hold the address, a name or contact details. */
export function toPublicRow(id: string, job: PostedJob, pricesBy: string) {
  const outward = job.postcode.toUpperCase().replace(/\s/g, "").slice(0, -3);
  return {
    id,
    source_name: POSTED_JOB_SOURCE,
    source_notice_id: id,
    notice_type: job.kind,
    procurement_stage: "tender",
    status: "active",
    title: job.title,
    // The facts are here too, so matching and searches can read them.
    description: [
      job.work,
      jobFacts(job)
        .map((f) => `${f.label}: ${f.value}`)
        .join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n"),
    buyer_name: isOrganisation(job.kind) ? job.organisation : null,
    region: `${job.town} ${outward}, ${regionOfPostcode(job.postcode)}`,
    value_amount: parseValue(job.budget),
    cpv_codes: [OWN_JOB_CPV],
    published_at: new Date().toISOString(),
    deadline_at: pricesBy,
  };
}

// ── Files ─────────────────────────────────────────────────────────────────────

export interface JobFile {
  id: string;
  kind: "photo" | "pdf";
  name: string;
}

export const MAX_FILES = 12;
export const MAX_PDF_BYTES = 4_000_000;

// ── The check for fakes ───────────────────────────────────────────────────────

const FREE_EMAIL =
  /@(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|aol|proton|protonmail|gmx|mail)\./i;

/** Things for the person checking to look at. None of them proves a fake. */
export function thingsToCheck(job: PostedJob, othersPosted: number): string[] {
  const words = `${job.title} ${job.work}`;
  return [
    /https?:|www\.|\b[\w-]+\.(com|co\.uk|net|org|uk|info)\b/i.test(words) &&
      "There's a web address or email in the description.",
    /(\d[\s-]?){10,}/.test(words) &&
      "There's a phone number in the description.",
    isOrganisation(job.kind) &&
      FREE_EMAIL.test(job.email) &&
      "It's from an organisation, but the email is a personal one.",
    othersPosted > 0 &&
      `The same email has posted ${othersPosted} other ${othersPosted === 1 ? "job" : "jobs"}.`,
  ].filter((s): s is string => Boolean(s));
}

// ── Prices from roofers ───────────────────────────────────────────────────────

/** Every firm prices the same parts, so the customer can compare them. */
export const PRICE_PARTS = [
  { key: "access", label: "Scaffolding and safe access" },
  { key: "strip", label: "Taking off the old roof, and waste" },
  { key: "roof", label: "The roof: materials and labour" },
  { key: "other", label: "Anything else" },
] as const;

export type PartKey = (typeof PRICE_PARTS)[number]["key"];

const amount = z
  .string()
  .trim()
  .refine((a) => {
    const pence = parsePence(a);
    return pence === null || pence >= 0;
  }, "Write each price as a number, such as 1,250.");

export const OfferSchema = z
  .object({
    /** visit: the firm wants to see it before giving a price. */
    type: z.enum(["price", "visit"]),
    parts: z.object({
      access: amount,
      strip: amount,
      roof: amount,
      other: amount,
    }),
    vat: z.enum(["", ...VAT_CHOICES.map((v) => v.value)]),
    not_included: text(1000),
    start: text(200),
    guarantee: text(300),
    message: text(2000),
    contact: text(100).min(2, "Add who the customer should ask for."),
    phone,
    email,
  })
  .superRefine((offer, ctx) => {
    if (offer.type !== "price") return;
    const need = (ok: unknown, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: "custom", path: [path], message });
    };
    need(offerTotals(offer).net > 0, "parts", "Add your price.");
    need(offer.vat, "vat", "Choose what happens with VAT.");
    need(offer.start, "start", "Say when you could start.");
    need(
      offer.not_included,
      "not_included",
      "Say what isn't included, or write “Nothing”.",
    );
  });

export type Offer = z.infer<typeof OfferSchema>;

export const EMPTY_OFFER: Offer = {
  type: "price",
  parts: { access: "", strip: "", roof: "", other: "" },
  vat: "",
  not_included: "",
  start: "",
  guarantee: "",
  message: "",
  contact: "",
  phone: "",
  email: "",
};

/** In pence. */
export function offerTotals(offer: Pick<Offer, "parts" | "vat">) {
  return totals({
    lines: PRICE_PARTS.map((p) => ({
      what: p.label,
      amount: offer.parts[p.key],
    })),
    vat: offer.vat,
  });
}

/** What the firm says about itself, copied from My business when it sends. */
export interface OfferFirm {
  name: string;
  company_number: string | null;
  website: string | null;
  cover: { amount: number; expires_at: string | null } | null;
  accreditations: string[];
  past_jobs: { work: string; finished: string }[];
}

/** The firm's cover against what the customer asked for. Null when it's enough. */
export function coverProblem(
  firm: Pick<OfferFirm, "cover">,
  needed: number,
  today: string,
): string | null {
  if (!needed) return null;
  if (!firm.cover) return "Hasn't said what cover it has";
  if (firm.cover.amount < needed) return "Less than you asked for";
  if (firm.cover.expires_at && firm.cover.expires_at < today)
    return "Has run out";
  return null;
}
