// How well a job suits a firm, as the AI reads it. The AI answers a few set
// questions about the work, the distance and the size. The points, the limits and the
// check against what the firm holds are worked out in lib/procurement/scoring.ts, so
// they are the same every time.
//
// Kept free of the database and the AI so it can be tested on its own.

import { createHash } from "crypto";
import * as z from "zod";
import { pickedRoofKinds } from "@/lib/firm-jobs";
import { MustHaveSchema } from "@/lib/must-haves-schema";
import { placeLabel } from "@/lib/procurement/places";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";

/** Change this when the instructions in lib/job-fit-ai.ts change. */
const VERSION = 1;
const MAX_DESCRIPTION = 4000;

export const JobFitSchema = z.object({
  work: z
    .enum(["main", "part", "minor", "none"])
    .describe("how much of the job is work this firm does"),
  work_note: z
    .string()
    .describe("the work in the job, in at most 12 plain words"),
  travel: z
    .enum(["near", "reachable", "far", "unknown"])
    .describe("how far the work is from the firm's base"),
  size: z
    .enum(["right", "big", "small", "unknown"])
    .describe("the firm's likely share of the job against what it can take on"),
  watch: z
    .array(z.string())
    .describe("at most 2 things in the notice that could catch this firm out"),
  must_haves: z.array(MustHaveSchema),
});

export type JobFit = z.infer<typeof JobFitSchema>;

export type FitFirm = Pick<
  OrganisationProfileRow,
  | "services"
  | "regions"
  | "registered_address"
  | "employee_count"
  | "company_size_band"
  | "annual_turnover"
  | "min_contract_value"
  | "max_contract_value"
>;

const pounds = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/**
 * What the AI is told about the firm. No name, and only the first half of the
 * postcode. Certificates and cover are left out because we compare those ourselves.
 */
export function firmFacts(firm: FitFirm): string {
  const { city, postcode } = firm.registered_address ?? {};
  const base = [city, postcode?.trim().replace(/\s*\d[a-z]{2}$/i, "")]
    .filter(Boolean)
    .join(", ");
  const people = firm.employee_count ?? firm.company_size_band;
  const kinds = pickedRoofKinds(firm.services);
  const services = firm.services.filter((s) => !kinds.includes(s));
  return [
    kinds.length > 0 && `Kinds of roof it does: ${kinds.join(", ")}`,
    services.length > 0 && `Work it does: ${services.join(", ")}`,
    `Based in: ${base || "not given"}`,
    `Areas it picked: ${firm.regions.join(", ") || "none, so anywhere"}`,
    people && `People: ${people}`,
    firm.annual_turnover && `Yearly turnover: ${pounds(firm.annual_turnover)}`,
    firm.min_contract_value &&
      `Smallest job it wants: ${pounds(firm.min_contract_value)}`,
    firm.max_contract_value &&
      `Biggest job it wants: ${pounds(firm.max_contract_value)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** What the AI is told about a job. */
export function jobFacts(job: OpportunityRow): string {
  const value = Number(job.value_amount);
  const day = (iso: string | null) => iso?.slice(0, 10) ?? "not given";
  return [
    `Title: ${job.title}`,
    job.lot_titles && `Parts: ${job.lot_titles}`,
    `Buyer: ${job.buyer_name ?? "not given"}`,
    `Where: ${placeLabel(job) ?? "not given"}`,
    `Value: ${value >= 100 ? pounds(value) : "not given"}`,
    job.framework_flag && "Shared between several firms or jobs: yes",
    `Runs: ${day(job.contract_start_at)} to ${day(job.contract_end_at)}`,
    `Description: ${(job.description ?? "none").slice(0, MAX_DESCRIPTION)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The same key means the same question, so the kept answer still holds. */
export function fitKey(job: OpportunityRow, firm: FitFirm): string {
  return createHash("sha256")
    .update(JSON.stringify([VERSION, firmFacts(firm), jobFacts(job)]))
    .digest("hex")
    .slice(0, 32);
}
