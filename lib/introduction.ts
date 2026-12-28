// A first letter to a buyer, asking to be one of the firms it asks for a price. It
// only says what the firm has told us, and the roofer reads it before sending.

import { normaliseInsurance } from "@/lib/procurement/types";
import type {
  InsuranceLine,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import { jobLine } from "@/lib/supplier-pack/facts";
import type { SupplierPack } from "@/lib/supplier-pack/types";
import type { BuilderWin } from "./builders";
import type { LocalBuyer } from "./buyers-near";
import type { ComingJob } from "./coming-up";
import type { FundedBuilding } from "./repair-grants/funded";
import { FUNDERS } from "./repair-grants/funders";

const MAX_JOBS = 3;

const COVER: Array<[InsuranceLine, string]> = [
  ["public_liability", "Public liability insurance"],
  ["employers_liability", "Employers’ liability insurance"],
];

/** "£5 million", or "£250,000". */
function pounds(n: number): string {
  return n >= 1_000_000
    ? `£${Number((n / 1_000_000).toFixed(1))} million`
    : `£${n.toLocaleString("en-GB")}`;
}

function joined(items: string[]): string {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export interface Introduction {
  subject: string;
  body: string;
  /** What would make it stronger, in words for the roofer. */
  missing: string[];
}

/** What the letter is about: the last contract, a job coming up, a win, or a grant. */
export type LetterAbout =
  | Pick<LocalBuyer, "name" | "jobs">
  | Pick<ComingJob, "buyer" | "title" | "kind" | "ends" | "lastEnds">
  | Pick<BuilderWin, "builder" | "buyer" | "title">
  | Pick<
      FundedBuilding,
      "recipient" | "project" | "list_name" | "amount" | "awarded_on"
    >;

const month = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });

function reason(about: LetterAbout): string {
  if ("builder" in about) {
    return `We saw that you won “${about.title}” for ${about.buyer}. If it includes any roof work, we would like to price it.`;
  }
  if ("jobs" in about) {
    const latest = about.jobs[0];
    return `We saw that ${about.name} awarded a contract for “${latest.title.trim()}” in ${month(latest.published)}, and we would like to be considered the next time you ask for prices for roofing work.`;
  }
  if ("list_name" in about) {
    const amount = about.amount ? ` ${pounds(about.amount)}` : " money";
    return `We saw that ${about.recipient} was given${amount} by ${FUNDERS[about.list_name].name} in ${month(about.awarded_on)} for “${about.project}”, and we would like to be considered for the roof work.`;
  }
  if (about.kind === "announced") {
    return `We saw your early notice for “${about.title}”, and we would like to be considered when you ask for prices.`;
  }
  if (about.lastEnds) {
    return `We understand that your contracts for “${about.title}” end between ${month(about.ends!)} and ${month(about.lastEnds)}, and we would like to be considered if you ask for prices for new ones.`;
  }
  return `We understand that your contract for “${about.title}” ends in ${month(about.ends!)}, and we would like to be considered if you ask for prices for a new one.`;
}

const ASK_ANNOUNCED =
  "Could you tell us:\n- when you expect to ask for prices\n- which website it will be on, and whether we should register first\n- who we should speak to about it";
const ASK_FUNDED =
  "Could you tell us:\n- whether you have chosen a roofer yet\n- when you expect to ask for prices\n- whether an architect or surveyor is running the job, and how to reach them";
const ASK_BUILDER =
  "Could you tell us:\n- whether you still need a roofer for this job\n- who chooses your roofing firms, and how to reach them\n- how we can be considered for your next jobs";
const ASK =
  "Could you tell us:\n- how we can be added to the firms you ask to quote\n- whether there is a supplier list or website we should register on\n- who looks after roof repairs and planned roofing work";

export function writeIntroduction(
  about: LetterAbout,
  profile: OrganisationProfileRow | null,
  pack: SupplierPack,
  now = new Date(),
): Introduction {
  const firm = profile?.name?.trim() || "[your business name]";
  const regions = profile?.regions ?? [];
  const insurance = normaliseInsurance(profile?.insurance);
  const today = now.toISOString().slice(0, 10);

  const cover = COVER.flatMap(([line, name]) => {
    const held = insurance?.[line];
    const expired = held?.expires_at && held.expires_at.slice(0, 10) < today;
    return held?.amount && !expired ? [`${name}: ${pounds(held.amount)}`] : [];
  });
  const badges = [
    ...new Set([
      ...(profile?.accreditations ?? []),
      ...(profile?.certifications ?? []),
      ...(profile?.memberships ?? []),
    ]),
  ];
  const facts = [
    ...cover,
    ...(badges.length > 0 ? [`Accreditations: ${joined(badges)}`] : []),
    ...pack.past_jobs
      .slice(0, MAX_JOBS)
      .map((job) => `Past job: ${jobLine(job).replace(/\.$/, "")}`),
  ];

  const body = [
    "Hello,",
    `We are ${firm}, a roofing contractor${regions.length > 0 ? ` working in ${joined(regions)}` : ""}. ${reason(about)}`,
    ...(facts.length > 0
      ? [`About us:\n${facts.map((f) => `- ${f}`).join("\n")}`]
      : []),
    "builder" in about
      ? ASK_BUILDER
      : "list_name" in about
        ? ASK_FUNDED
        : "kind" in about && about.kind === "announced"
          ? ASK_ANNOUNCED
          : ASK,
    "We are happy to send our insurance certificates and references.",
    `Kind regards,\n${pack.responsible_person?.trim() || "[your name]"}\n${firm}\n[your phone number]`,
  ].join("\n\n");

  return {
    subject: `Roofing contractor: ${firm}`,
    body,
    missing: [
      ...(cover.length === 0 ? ["your insurance"] : []),
      ...(pack.past_jobs.length === 0 ? ["past jobs"] : []),
    ],
  };
}
