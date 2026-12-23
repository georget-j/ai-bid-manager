// A first letter to a buyer, asking to be one of the firms it asks for a price. It
// only says what the firm has told us, and the roofer reads it before sending.

import { normaliseInsurance } from "@/lib/procurement/types";
import type {
  InsuranceLine,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import { jobLine } from "@/lib/supplier-pack/facts";
import type { SupplierPack } from "@/lib/supplier-pack/types";
import type { LocalBuyer } from "./buyers-near";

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

export function writeIntroduction(
  buyer: Pick<LocalBuyer, "name" | "jobs">,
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

  const latest = buyer.jobs[0];
  const awarded = new Date(latest.published).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });
  const body = [
    "Hello,",
    `We are ${firm}, a roofing contractor${regions.length > 0 ? ` working in ${joined(regions)}` : ""}. We saw that ${buyer.name} awarded a contract for “${latest.title.trim()}” in ${awarded}, and we would like to be considered the next time you ask for prices for roofing work.`,
    ...(facts.length > 0
      ? [`About us:\n${facts.map((f) => `- ${f}`).join("\n")}`]
      : []),
    "Could you tell us:\n- how we can be added to the firms you ask to quote\n- whether there is a supplier list or website we should register on\n- who looks after roof repairs and planned roofing work",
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
