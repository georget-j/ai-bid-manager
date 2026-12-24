// The details a firm types into its profile, written out as one source the
// drafting step can quote. Without this, answers come only from uploaded
// documents, and a firm that filled in its insurance and turnover is still told
// there is nothing to answer from.

import {
  normaliseInsurance,
  type InsuranceLine,
  type ManufacturerApproval,
  type OrganisationProfileRow,
} from "@/lib/procurement/types";
import type { CoverFact } from "@/lib/docx-kit";
import type { RetrievedChunk } from "@/lib/schema";

/** Stands in for a chunk id, so citations to the profile pass verifyCitations. */
export const PROFILE_CHUNK_ID = "business-profile";
export const PROFILE_SOURCE_TITLE = "Your business details";

const INSURANCE_LABELS = {
  public_liability: "Public liability insurance",
  employers_liability: "Employers' liability insurance",
  professional_indemnity: "Professional indemnity insurance",
} satisfies Record<InsuranceLine, string>;

function money(amount: number): string {
  return `£${amount.toLocaleString("en-GB")}`;
}

function date(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function list(label: string, values: string[] | null | undefined) {
  const clean = (values ?? []).map((v) => v.trim()).filter(Boolean);
  return clean.length > 0 ? `${label}: ${clean.join(", ")}.` : null;
}

/** "Bauder (felt roofs)" */
export function approvalName(a: ManufacturerApproval): string {
  return a.system ? `${a.manufacturer} (${a.system})` : a.manufacturer;
}

/** One plain statement per detail the firm has filled in. */
export function profileFacts(
  profile: OrganisationProfileRow,
  now: Date = new Date(),
): string[] {
  const today = now.toISOString().slice(0, 10);
  const facts: Array<string | null> = [
    `Business name: ${profile.name}.`,
    list("Also trades as", profile.trading_names),
    profile.legal_form ? `Legal form: ${profile.legal_form}.` : null,
    profile.company_number
      ? `Company number: ${profile.company_number}.`
      : null,
    profile.vat_number ? `VAT number: ${profile.vat_number}.` : null,
  ];

  const address = profile.registered_address;
  if (address) {
    const parts = [
      address.line1,
      address.line2,
      address.city,
      address.postcode,
      address.country,
    ].filter(Boolean);
    if (parts.length > 0) {
      facts.push(`Registered address: ${parts.join(", ")}.`);
    }
  }

  facts.push(
    profile.website ? `Website: ${profile.website}` : null,
    profile.incorporation_date
      ? `Incorporated on ${date(profile.incorporation_date)}.`
      : null,
    profile.year_established
      ? `Trading since ${profile.year_established}.`
      : null,
    list("Work we do", profile.services),
    list("Areas we cover", profile.regions),
    list("Sectors we work in", profile.sectors),
    profile.employee_count != null
      ? `Number of employees: ${profile.employee_count}.`
      : null,
    profile.annual_turnover != null
      ? `Annual turnover: ${money(profile.annual_turnover)}.`
      : null,
  );

  const insurance = normaliseInsurance(profile.insurance);
  for (const line of Object.keys(INSURANCE_LABELS) as InsuranceLine[]) {
    const label = INSURANCE_LABELS[line];
    const cover = insurance?.[line];
    if (!cover?.amount) continue;
    const insurer = cover.insurer ? ` with ${cover.insurer}` : "";
    const policy = cover.policy_number
      ? `, policy number ${cover.policy_number}`
      : "";
    const expiry = !cover.expires_at
      ? ""
      : cover.expires_at.slice(0, 10) < today
        ? `. This policy expired on ${date(cover.expires_at)}`
        : `, valid until ${date(cover.expires_at)}`;
    facts.push(`${label}: ${money(cover.amount)}${insurer}${policy}${expiry}.`);
  }

  facts.push(
    list("Certifications", profile.certifications),
    list("Accreditations", profile.accreditations),
    list("Memberships", profile.memberships),
    ...(profile.manufacturer_approvals ?? []).map((a) => {
      const line = `Approved by the manufacturer to install: ${approvalName(a)}`;
      if (!a.expires_at) return `${line}.`;
      return a.expires_at.slice(0, 10) < today
        ? `${line}. This approval ran out on ${date(a.expires_at)}.`
        : `${line}, valid until ${date(a.expires_at)}.`;
    }),
    list(
      "Frameworks we have a place on",
      (profile.frameworks ?? [])
        .filter((f) => !f.expires_at || f.expires_at.slice(0, 10) >= today)
        .map((f) => (f.reference ? `${f.name} (${f.reference})` : f.name)),
    ),
    list(
      "Written policies in place",
      (profile.policies ?? []).map((p) =>
        p.last_reviewed
          ? `${p.name} (last reviewed ${date(p.last_reviewed)})`
          : p.name,
      ),
    ),
    list("Social value commitments", profile.social_value),
    list(
      "Key people",
      (profile.key_people ?? []).map((p) => `${p.name} (${p.role})`),
    ),
  );

  return facts.filter((f): f is string => f !== null);
}

/** Current cover as table rows: type, amount, insurer and policy, expiry. */
export function insuranceRows(
  profile: OrganisationProfileRow,
  now: Date = new Date(),
): string[][] {
  const today = now.toISOString().slice(0, 10);
  const insurance = normaliseInsurance(profile.insurance);
  return (Object.keys(INSURANCE_LABELS) as InsuranceLine[]).flatMap((line) => {
    const cover = insurance?.[line];
    if (!cover?.amount) return [];
    if (cover.expires_at && cover.expires_at.slice(0, 10) < today) return [];
    return [
      [
        INSURANCE_LABELS[line].replace(" insurance", ""),
        money(cover.amount),
        [cover.insurer, cover.policy_number].filter(Boolean).join(", ") ||
          "On the certificate",
        cover.expires_at ? date(cover.expires_at) : "On the certificate",
      ],
    ];
  });
}

export function profileChunk(
  profile: OrganisationProfileRow | null,
  now?: Date,
): RetrievedChunk | null {
  if (!profile) return null;
  return {
    id: PROFILE_CHUNK_ID,
    document_id: PROFILE_CHUNK_ID,
    document_title: PROFILE_SOURCE_TITLE,
    content: profileFacts(profile, now).join("\n"),
    similarity: 1,
    metadata: null,
  };
}

/** Up to four facts that earn trust at a glance, for the response's cover. */
export function coverFacts(
  profile: OrganisationProfileRow | null,
  now: Date = new Date(),
): CoverFact[] {
  if (!profile) return [];
  const facts: CoverFact[] = [];
  const since =
    profile.year_established ?? profile.incorporation_date?.slice(0, 4);
  if (since) facts.push({ label: "Trading since", value: String(since) });
  if (profile.employee_count && profile.employee_count > 1) {
    facts.push({
      label: "Our team",
      value: `${profile.employee_count} people`,
    });
  }
  const cover = normaliseInsurance(profile.insurance)?.public_liability;
  const expired =
    cover?.expires_at &&
    cover.expires_at.slice(0, 10) < now.toISOString().slice(0, 10);
  if (cover?.amount && !expired) {
    facts.push({
      label: "Public liability cover",
      value: money(cover.amount),
    });
  }
  const badges = [
    ...new Set([
      ...(profile.accreditations ?? []),
      ...(profile.certifications ?? []),
    ]),
  ].filter((b) => b.trim());
  if (badges.length > 0) {
    facts.push({
      label: "Accredited by",
      value: badges.slice(0, 3).join(", "),
    });
  }
  return facts;
}
