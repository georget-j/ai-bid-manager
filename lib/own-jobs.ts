// Jobs a firm adds itself: private invitations, framework jobs, and enquiries from
// main contractors or architects. They are rows in `opportunities` with
// `added_by_org_id` set, so everything that works for a tender works for them.
// Safe to import from both server and client code.

import * as z from "zod";
import { londonParts, londonTimeToIso } from "@/lib/dates";
import type { OpportunityRow } from "@/lib/procurement/types";

export const OWN_JOB_SOURCE = "own-job";

/** Roofing, so an own job gets the roofing headings whatever it is called. */
export const OWN_JOB_CPV = "45261000";

export const OWN_JOB_KINDS = [
  { key: "client", label: "The client", short: "Invited" },
  { key: "contractor", label: "A main contractor", short: "Main contractor" },
  {
    key: "architect",
    label: "An architect or surveyor",
    short: "Architect or surveyor",
  },
  { key: "framework", label: "A framework I'm on", short: "Framework job" },
] as const;

export type OwnJobKind = (typeof OWN_JOB_KINDS)[number]["key"];

export interface OwnJobDetails {
  kind: OwnJobKind;
  /** The framework it came through. */
  framework: string | null;
  /** Who to speak to, as the firm typed it. */
  contact: string | null;
}

/** What the form holds. Everything is text until it is saved. */
export interface OwnJobForm {
  title: string;
  buyer: string;
  kind: OwnJobKind;
  framework: string;
  contact: string;
  deadlineDate: string;
  deadlineTime: string;
  value: string;
  place: string;
  description: string;
}

/** Stands for "any time that day" when the firm gives a date and no time. */
const END_OF_DAY = "23:59";

/** "£30,000", "30k" or "1.2m" as a number. Null when empty, NaN when unreadable. */
export function parseValue(typed: string): number | null {
  const text = typed.toLowerCase().replace(/[£,\s]/g, "");
  if (!text) return null;
  const m = text.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return NaN;
  return Math.round(
    Number(m[1]) * (m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1),
  );
}

function isRealDate(date: string): boolean {
  const d = new Date(`${date}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-GB")} characters.`);

export const OwnJobSchema = z
  .object({
    title: text(200).min(1, "Give the job a name."),
    buyer: text(200),
    kind: z.enum(["client", "contractor", "architect", "framework"]),
    framework: text(200),
    contact: text(300),
    deadlineDate: z
      .string()
      .refine((d) => d === "" || isRealDate(d), "Check the deadline date."),
    deadlineTime: z
      .string()
      .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "Check the deadline time."),
    value: z.string().refine((v) => {
      const n = parseValue(v);
      return n === null || (n >= 0 && n < 1e10);
    }, "Write the value as a number, such as 30,000."),
    place: text(200),
    description: text(20_000),
  })
  .refine((f) => f.deadlineDate !== "" || f.deadlineTime === "", {
    message: "Add the deadline date as well as the time.",
    path: ["deadlineDate"],
  });

/** The columns an own job fills in. */
export function toOwnJobRow(form: z.infer<typeof OwnJobSchema>) {
  const details: OwnJobDetails = {
    kind: form.kind,
    framework: form.kind === "framework" ? form.framework || null : null,
    contact: form.contact || null,
  };
  return {
    title: form.title,
    buyer_name: form.buyer || null,
    region: form.place || null,
    description: form.description || null,
    value_amount: parseValue(form.value),
    deadline_at: form.deadlineDate
      ? londonTimeToIso(form.deadlineDate, form.deadlineTime || END_OF_DAY)
      : null,
    own_job: details,
  };
}

export function toOwnJobForm(job: OpportunityRow): OwnJobForm {
  const deadline = job.deadline_at ? londonParts(job.deadline_at) : null;
  return {
    title: job.title,
    buyer: job.buyer_name ?? "",
    kind: job.own_job?.kind ?? "client",
    framework: job.own_job?.framework ?? "",
    contact: job.own_job?.contact ?? "",
    deadlineDate: deadline?.date ?? "",
    deadlineTime: deadline && deadline.time !== END_OF_DAY ? deadline.time : "",
    value:
      job.value_amount == null
        ? ""
        : Number(job.value_amount).toLocaleString("en-GB"),
    place: job.region ?? "",
    description: job.description ?? "",
  };
}

export const EMPTY_OWN_JOB: OwnJobForm = {
  title: "",
  buyer: "",
  kind: "client",
  framework: "",
  contact: "",
  deadlineDate: "",
  deadlineTime: "",
  value: "",
  place: "",
  description: "",
};

/** "Main contractor" and so on, for a line about the job. */
export function ownJobLabel(details: OwnJobDetails): string {
  return (
    OWN_JOB_KINDS.find((k) => k.key === details.kind)?.short ?? "Your own job"
  );
}

/** PostgREST filter: public notices, plus this firm's own jobs. */
export function visibleTo(orgId: string): string {
  return `added_by_org_id.is.null,added_by_org_id.eq.${orgId}`;
}
