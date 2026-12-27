// What a supplier list will ask for, and whether the firm has it yet. Worked out
// from the business profile and the pack every time, so nothing can go stale.

import {
  normaliseInsurance,
  type InsuranceLine,
  type OrganisationProfileRow,
} from "@/lib/procurement/types";
import { daysUntil } from "@/lib/dates";
import { SSIP_SCHEME } from "@/lib/safety-schemes";
import { missingPractices, POLICIES, practicesOf } from "./policies";
import type { SupplierPack } from "./types";

export type ItemStatus = "ready" | "check" | "todo";

export interface ChecklistItem {
  id: string;
  label: string;
  status: ItemStatus;
  /** What we found, or what to do next. */
  detail: string;
  /** Where to fix it. A "#" link is on the same page. */
  href: string;
}

/** Files to have to hand. The firm attaches these itself, so it ticks them off. */
export const DOCUMENTS: { id: string; label: string; note: string }[] = [
  {
    id: "insurance-certificates",
    label: "Insurance certificates",
    note: "The current ones, showing your business name exactly as you registered it.",
  },
  {
    id: "accounts",
    label: "Your last two years of accounts",
    note: "The full set from your accountant. A sole trader can usually send tax returns. New firms can ask to send a bank letter or a forecast.",
  },
  {
    id: "safety-certificate",
    label: "Safety certificate",
    note: "From CHAS, SafeContractor, Constructionline or similar, if you have one.",
  },
  {
    id: "waste-carrier",
    label: "Waste carrier registration",
    note: "If you take waste away yourself. Otherwise, your skip firm’s.",
  },
  {
    id: "training-cards",
    label: "Training records and cards",
    note: "CSCS cards, working at height, asbestos awareness and first aid.",
  },
  {
    id: "method-statement",
    label: "A recent risk assessment and method statement",
    note: "From a real roof in the last 12 months. Take out the client’s private details.",
  },
];

/** Safety schemes that recognise each other's checks, plus how firms write them. */
const SAFETY_SCHEMES = new RegExp(
  `${SSIP_SCHEME.source}|\\b(constructionline|eurosafe|iso\\s?45001)\\b`,
  "i",
);

export const JOBS_WANTED = 3;

function insuranceItem(
  profile: OrganisationProfileRow | null,
  line: InsuranceLine,
  label: string,
  missing: string,
  now: Date,
): ChecklistItem {
  const cover = normaliseInsurance(profile?.insurance)?.[line];
  const base = { id: line, label, href: "/profile" };
  if (!cover?.amount) return { ...base, status: "todo", detail: missing };
  const amount = `£${cover.amount.toLocaleString("en-GB")}`;
  if (!cover.expires_at) {
    return {
      ...base,
      status: "check",
      detail: `${amount}. Add the expiry date, because buyers check it.`,
    };
  }
  const left = daysUntil(`${cover.expires_at.slice(0, 10)}T23:59:59Z`, now);
  const day = new Date(cover.expires_at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  if (left <= 0) {
    return {
      ...base,
      status: "todo",
      detail: `${amount}, but it ran out on ${day}. Add the new policy.`,
    };
  }
  return {
    ...base,
    status: left <= 30 ? "check" : "ready",
    detail:
      left <= 30
        ? `${amount}, but it runs out on ${day}.`
        : `${amount}, valid until ${day}.`,
  };
}

export function buildChecklist(
  profile: OrganisationProfileRow | null,
  pack: SupplierPack,
  now: Date = new Date(),
): ChecklistItem[] {
  const address = profile?.registered_address;
  const missingDetails = [
    !profile?.name?.trim() && "business name",
    !(address?.line1 && address?.postcode) && "address",
    !profile?.company_number &&
      profile?.legal_form !== "sole-trader" &&
      profile?.legal_form !== "partnership" &&
      "company number",
  ].filter(Boolean);

  const schemes = [
    ...(profile?.accreditations ?? []),
    ...(profile?.certifications ?? []),
    ...(profile?.memberships ?? []),
  ].filter((a) => SAFETY_SCHEMES.test(a));

  const jobs = pack.past_jobs.length;
  const recordDone =
    pack.reportable_accidents != null && pack.enforcement_action != null;

  const has = (id: string) => pack.own_policies.includes(id);
  const started = POLICIES.filter(
    (p) =>
      has(p.id) || practicesOf(p).some((x) => pack.practices.includes(x.id)),
  );
  const done = started.filter(
    (p) => has(p.id) || missingPractices(p, pack.practices).length === 0,
  );
  const needsPerson =
    started.some((p) => !has(p.id)) &&
    !(pack.responsible_person && pack.responsible_role);

  return [
    {
      id: "details",
      label: "Business details",
      status: missingDetails.length === 0 ? "ready" : "todo",
      detail:
        missingDetails.length === 0
          ? "Name, address and registration are filled in."
          : `Add your ${missingDetails.join(", ")}.`,
      href: "/profile",
    },
    insuranceItem(
      profile,
      "public_liability",
      "Public liability insurance",
      "Add your cover. Many councils ask for £5 million.",
      now,
    ),
    insuranceItem(
      profile,
      "employers_liability",
      "Employers’ liability insurance",
      "Add your cover. If you employ anyone, the law asks for at least £5 million. If it’s only you, buyers may not need it.",
      now,
    ),
    {
      id: "safety-scheme",
      label: "Safety certificate",
      status: schemes.length > 0 ? "ready" : "todo",
      detail:
        schemes.length > 0
          ? `${schemes.join(", ")}.`
          : "Many lists ask for CHAS, SafeContractor or similar. Prices start at about £350 to £450 a year for the smallest firms, so check that a list you want needs it before you pay.",
      href: "/profile",
    },
    {
      id: "jobs",
      label: "Past jobs",
      status: jobs >= JOBS_WANTED ? "ready" : jobs > 0 ? "check" : "todo",
      detail:
        jobs >= JOBS_WANTED
          ? `${jobs} jobs added.`
          : `${jobs === 0 ? "None" : jobs} added. Buyers usually ask for up to three from the last few years.`,
      href: "#jobs",
    },
    {
      id: "safety-record",
      label: "Safety record",
      status: recordDone ? "ready" : "todo",
      detail: recordDone ? "Answered." : "Two quick questions.",
      href: "#safety-record",
    },
    {
      id: "policies",
      label: "Written policies",
      status:
        done.length === POLICIES.length && !needsPerson
          ? "ready"
          : started.length > 0
            ? "check"
            : "todo",
      detail: needsPerson
        ? "Add who is responsible for them."
        : `${done.length} of ${POLICIES.length} done.`,
      href: "#policies",
    },
  ];
}
