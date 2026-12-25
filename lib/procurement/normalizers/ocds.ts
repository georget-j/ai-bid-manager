import type {
  NormalizedOpportunity,
  NormalizedLot,
  NormalizedDocument,
  ProcurementStage,
  OpportunityStatus,
  ProcurementSourceName,
} from "../types";
import { readLocalOnly } from "@/lib/local-only";
import { readAward } from "./award";
import { isWholeCountry, regionOfPostcode, ukPlace } from "../places";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

// Substring matching keeps us forward-compatible with the OCDS tag vocabulary,
// including the Procurement Act 2023 (Feb 2025) additions — e.g. pipeline notices
// (planning), contractAmendment / contractTermination (contract), awardUpdate
// (award) all map to a sensible stage and are never dropped.
export function mapOcdsStage(tags: unknown): ProcurementStage {
  if (!Array.isArray(tags)) return "unknown";
  const t = tags.join(" ").toLowerCase();
  if (t.includes("planning") || t.includes("prior")) return "planning";
  if (t.includes("tender")) return "tender";
  if (t.includes("award")) return "award";
  if (t.includes("contract")) return "contract";
  if (t.includes("implementation")) return "implementation";
  return "unknown";
}

function mapTenderStatus(
  tenderStatus: unknown,
  deadlineAt: string | null,
  tags?: unknown,
): OpportunityStatus {
  // A cancellation/withdrawal/termination notice is cancelled regardless of the
  // tender.status (Procurement Act contractTermination / award/tenderCancellation).
  if (Array.isArray(tags)) {
    const t = tags.join(" ").toLowerCase();
    if (
      t.includes("cancellation") ||
      t.includes("withdraw") ||
      t.includes("termination")
    ) {
      return "cancelled";
    }
  }
  if (typeof tenderStatus === "string") {
    const s = tenderStatus.toLowerCase();
    if (s === "active" || s === "open") return "active";
    if (s === "complete" || s === "closed" || s === "unsuccessful")
      return "closed";
    if (s === "cancelled" || s === "withdrawn") return "cancelled";
    if (s === "planned") return "planned";
  }
  // Derive from deadline
  if (deadlineAt) {
    const past = new Date(deadlineAt).getTime() < Date.now();
    return past ? "closed" : "active";
  }
  return "unknown";
}

// A big contract can list dozens of codes, and the one that matters to a trade
// may be near the end.
const MAX_CPV_CODES = 50;

/**
 * Every code on the notice. Under the Procurement Act they are only in each
 * item's additionalClassifications, with nothing on the tender itself.
 */
function extractCpvCodes(tender: AnyRecord): string[] {
  const codes = [tender, ...((tender.items ?? []) as AnyRecord[])]
    .flatMap((x) => [x.classification, ...(x.additionalClassifications ?? [])])
    .filter((c) => c?.id)
    .map((c) => String(c.id));
  return [...new Set(codes)].slice(0, MAX_CPV_CODES);
}

/** Before VAT where the notice gives that. Some buyers only give it with VAT. */
function amountOf(value: AnyRecord | undefined): number | null {
  return value?.amount ?? value?.amountGross ?? null;
}

function normalizeLots(lots: unknown[]): NormalizedLot[] {
  return lots.map((l) => {
    const lot = l as AnyRecord;
    return {
      id: lot.id ? String(lot.id) : null,
      title: lot.title ?? null,
      description: lot.description ?? null,
      valueAmount: amountOf(lot.value),
      valueCurrency: lot.value?.currency ?? "GBP",
      cpvCodes: lot.classification?.id ? [String(lot.classification.id)] : [],
      deadlineAt: lot.tenderPeriod?.endDate ?? null,
    };
  });
}

function normalizeDocuments(docs: unknown[]): NormalizedDocument[] {
  return docs.map((d) => {
    const doc = d as AnyRecord;
    return {
      id: doc.id ? String(doc.id) : null,
      title: doc.title ?? doc.documentType ?? "Document",
      documentType: doc.documentType ?? null,
      url: doc.url ?? null,
      format: doc.format ?? null,
      publishedAt: doc.datePublished ?? null,
    };
  });
}

function findBuyer(release: AnyRecord): AnyRecord | null {
  const parties: AnyRecord[] = release.parties ?? [];
  // Prefer the parties entry — it carries the address. release.buyer is usually a
  // bare {name, id} stub with no address, which is why region was always null.
  const byRole = parties.find(
    (p) => Array.isArray(p.roles) && p.roles.includes("buyer"),
  );
  if (byRole) return byRole;
  if (release.buyer?.id) {
    const byId = parties.find((p) => String(p.id) === String(release.buyer.id));
    if (byId) return byId;
  }
  return (release.buyer as AnyRecord) ?? parties[0] ?? null;
}

/** Best-available location from an OCDS address. CF gives locality + countryName
 *  (no NUTS region), so fall back through them. */
function addressRegion(address: AnyRecord | undefined): string | null {
  if (!address) return null;
  return address.region ?? address.locality ?? address.countryName ?? null;
}

/**
 * Where the work is. Buyers give this per item; the buyer's own office can be the
 * other end of the country. When they only say "UK", their office is the better
 * clue.
 */
function workRegion(
  tender: AnyRecord,
  buyerAddress: AnyRecord | undefined,
): string | null {
  const addresses = ((tender.items ?? []) as AnyRecord[]).flatMap(
    (i) => (i.deliveryAddresses ?? []) as AnyRecord[],
  );
  const places = addresses
    .map((a) => ukPlace(a.region) ?? regionOfPostcode(a.postalCode))
    .filter((p) => p !== null);
  const exact = [...new Set(places)].filter((p) => !isWholeCountry(p));
  if (exact.length > 0) return exact.join(", ");
  return buyerPlace(buyerAddress) ?? places[0] ?? null;
}

/** The buyer's place, with its region added when only a town is given. */
function buyerPlace(address: AnyRecord | undefined): string | null {
  const given = addressRegion(address);
  if (!given || ukPlace(given)) return given;
  const region = regionOfPostcode(address?.postalCode);
  return region ? `${given.trim()}, ${region}` : given;
}

/** What an early notice says about when: its dates are on the lots. */
function plannedDates(tender: AnyRecord) {
  const periods = ((tender.lots ?? []) as AnyRecord[]).map(
    (l) => l.contractPeriod ?? {},
  );
  const days = (key: string) =>
    periods
      .map((p) => p[key])
      .filter((d): d is string => typeof d === "string")
      .sort();
  return {
    expectedAt: (tender.communication?.futureNoticeDate as string) ?? null,
    contractStartAt: days("startDate")[0] ?? null,
    contractEndAt: days("endDate").at(-1) ?? null,
  };
}

export function normalizeOcdsRelease(
  release: unknown,
  sourceName: ProcurementSourceName,
): NormalizedOpportunity {
  const r = release as AnyRecord;
  const tender: AnyRecord = r.tender ?? {};
  const buyer = findBuyer(r);

  const tenderPeriod: AnyRecord = tender.tenderPeriod ?? {};
  const contractPeriod: AnyRecord = tender.contractPeriod ?? {};
  const value: AnyRecord = tender.value ?? r.value ?? {};

  // When firms apply first and price later, the only date is for applying.
  const deadlineAt: string | null =
    tenderPeriod.endDate ?? tender.expressionOfInterestDeadline ?? null;
  const stage = mapOcdsStage(r.tag);
  const award = stage === "award" ? readAward(r) : null;
  const planned = stage === "planning" ? plannedDates(tender) : null;

  return {
    canonicalOcid: r.ocid ?? null,
    sourceName,
    sourceNoticeId: String(r.id ?? r.ocid ?? crypto.randomUUID()),
    sourceUrl: r.links?.self ?? award?.noticeUrl ?? null,
    submissionUrl: tender.submissionMethodDetails ?? null,

    title: tender.title ?? r.title ?? "Untitled opportunity",
    description: tender.description ?? r.description ?? null,

    buyerName: buyer?.name ?? r.buyer?.name ?? null,
    buyerIdentifier: buyer?.identifier?.id ? String(buyer.identifier.id) : null,
    buyerRegion: addressRegion(buyer?.address),

    noticeType: Array.isArray(r.tag) ? r.tag.join(", ") : null,
    procurementStage: stage,
    status: mapTenderStatus(tender.status, deadlineAt, r.tag),

    cpvCodes: extractCpvCodes(tender),
    region: workRegion(tender, buyer?.address),

    // What was paid, rather than what the buyer first expected.
    valueAmount: award?.value ?? amountOf(value),
    valueCurrency: value.currency ?? "GBP",

    publishedAt: r.date ?? null,
    updatedAt: r.date ?? null,
    deadlineAt,
    contractStartAt:
      contractPeriod.startDate ??
      award?.startsAt ??
      planned?.contractStartAt ??
      null,
    contractEndAt:
      contractPeriod.endDate ?? award?.endsAt ?? planned?.contractEndAt ?? null,
    ...(planned && { expectedAt: planned.expectedAt }),
    ...(award && { winners: award.winners, howBought: award.howBought }),

    localOnly: readLocalOnly(tender),

    frameworkFlag: Boolean(tender.techniques?.hasFrameworkAgreement),
    lots: normalizeLots(tender.lots ?? []),
    documents: normalizeDocuments(tender.documents ?? []),

    rawJson: release,
  };
}
