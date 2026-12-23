// What an award notice says about the contract: who won it, for how much, until
// when, and whether other firms had a chance. The sources put these in different
// places: Find a Tender and Public Contracts Scotland on the contract, Contracts
// Finder on the award.

import type { HowBought } from "../types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export interface AwardFacts {
  winners: string[];
  /** In pounds, before VAT where the notice gives that. */
  value: number | null;
  startsAt: string | null;
  endsAt: string | null;
  howBought: HowBought | null;
  noticeUrl: string | null;
}

/** A national framework can have hundreds of winners. */
const MAX_WINNERS = 10;

export function howBought(tender: AnyRecord): HowBought | null {
  const method = String(tender.procurementMethod ?? "").toLowerCase();
  const details = String(tender.procurementMethodDetails ?? "").toLowerCase();
  // The details come first: "limited" covers both asking a few firms and asking one.
  if (
    /call-off|under (a )?framework|from a (framework|dynamic)/.test(details)
  ) {
    return "list";
  }
  if (/without (competition|prior publication)|direct award/.test(details)) {
    return "direct";
  }
  if (/limited competition|competitive quotation/.test(details)) {
    return "invited";
  }
  if (method === "direct") return "direct";
  if (method === "limited") return "invited";
  if (method === "open" || method === "selective") return "advertised";
  return null;
}

function total(rows: AnyRecord[]): number | null {
  const amounts = rows
    .map((r) => r.value)
    .filter((v) => v && (v.currency ?? "GBP") === "GBP")
    .map((v) => Number(v.amount ?? v.amountGross))
    .filter((n) => n > 0);
  if (amounts.length === 0) return null;
  // Several firms on one framework are each listed with the whole amount.
  if (new Set(amounts).size === 1) return amounts[0];
  return amounts.reduce((a, b) => a + b, 0);
}

export function readAward(release: AnyRecord): AwardFacts {
  const awards: AnyRecord[] = release.awards ?? [];
  const contracts: AnyRecord[] = release.contracts ?? [];
  const periods = [
    ...contracts.map((c) => c.period),
    ...awards.map((a) => a.contractPeriod),
  ].filter(Boolean);
  const latest = (days: unknown[]) =>
    (days.filter((d) => typeof d === "string") as string[]).sort().at(-1) ??
    null;

  const winners = awards
    .flatMap((a) => (a.suppliers ?? []) as AnyRecord[])
    .map((s) => String(s.name ?? "").trim())
    .filter(Boolean);

  const documents: AnyRecord[] = [
    ...awards,
    ...contracts,
    release.tender ?? {},
  ].flatMap((x) => x.documents ?? []);

  return {
    winners: [...new Set(winners)].slice(0, MAX_WINNERS),
    value: total(contracts) ?? total(awards),
    startsAt:
      (
        periods
          .map((p) => p.startDate)
          .filter((d) => typeof d === "string") as string[]
      ).sort()[0] ?? null,
    endsAt: latest(periods.map((p) => p.endDate)),
    howBought: howBought(release.tender ?? {}),
    noticeUrl:
      documents.find(
        (d) =>
          /^(award|contract)Notice$/.test(d.documentType ?? "") &&
          /^https:\/\//.test(d.url ?? ""),
      )?.url ?? null,
  };
}
