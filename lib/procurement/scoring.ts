import type {
  OpportunityRow,
  OrganisationProfileRow,
  OpportunityMatchRow,
  RecommendedAction,
} from "./types";
import {
  doesHeritage,
  isHeritageRoofWork,
  jobSize,
  whyNot,
  type Reason,
} from "@/lib/firm-jobs";
import { ukDay } from "@/lib/bid-dates";
import { jobDaysLeft } from "@/lib/dates";
import { describesRoofWork, doesFocusTrade } from "@/lib/focus";
import type { JobFit } from "@/lib/job-fit";
import { checkNotice } from "@/lib/must-haves";
import { isBasedNear, localOnlyText } from "@/lib/local-only";
import { cpvPrefix, matchCpvCodes } from "./cpv";
import { isInPlaces, placeLabel } from "./places";
import { mentionsTerm } from "./terms";

export type LeftOut = Reason["about"] | "area" | "work";

export interface ScoringResult {
  fitScore: number;
  readinessScore: number;
  recommendedAction: RecommendedAction;
  reasons: string[];
  risks: string[];
  missingRequirements: string[];
  /**
   * False when the profile says what the business does and the notice's codes and
   * name don't match it. Such a tender can still score on region, value and
   * deadline, but shouldn't be recommended. A mention in the description isn't
   * enough: most building jobs mention a roof somewhere.
   */
  relevant: boolean;
  /** Why it shouldn't be recommended even though it is the firm's trade, or null. */
  leftOut: LeftOut | null;
}

function recommendAction(score: number): RecommendedAction {
  if (score >= 80) return "bid";
  if (score >= 60) return "maybe";
  if (score >= 40) return "needs-review";
  return "do-not-bid";
}

/** The most a job can score when something about it has to be checked first. */
const CHECK_FIRST = 59;
/** The most when one thing it asks for may be missing. */
const ALMOST = 79;
const WORK_POINTS = { main: 50, part: 28, minor: 8, none: 0 };
const TRAVEL_POINTS = { near: 15, reachable: 9, unknown: 7, far: 0 };

const pounds = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/**
 * How well a tender suits a firm. Reasons, risks and missing requirements are shown
 * to the firm as they are, most useful first, so write them for a roofer.
 *
 * Points: the work 30, how much of it the notice names 20, area 15, preferred
 * buyer 5, size 15, time left 15. Certificates don't count: a small firm with none
 * can still win a small job, so they are only something to check.
 *
 * `fit` is what the AI made of the job (lib/job-fit.ts). With it, the work counts for
 * 50 by how much of the job it is, and the area goes by distance. The rules about
 * size, time and what the firm leaves out are the same either way.
 */
export function scoreOpportunity(
  opp: OpportunityRow,
  profile: OrganisationProfileRow,
  fit?: JobFit,
): ScoringResult {
  const reasons: string[] = [];
  const risks: string[] = [];
  const missingRequirements: string[] = [];
  let score = 0;
  // The most the tender can score, whatever else is good about it.
  let cap = 100;

  const name = `${opp.title} ${opp.lot_titles ?? ""}`;
  const text = `${name} ${opp.description ?? ""}`;

  // Area
  let outsideArea = false;
  const distance = fit && TRAVEL_POINTS[fit.travel];
  if (profile.regions.length > 0) {
    const inArea = isInPlaces(opp, profile.regions);
    const where = placeLabel(opp);
    if (inArea) {
      score += distance ?? 15;
      reasons.push(
        fit?.travel === "near"
          ? `Close to you: ${where}`
          : `In your area: ${where}`,
      );
    } else if (inArea === false) {
      outsideArea = true;
      risks.push(`Outside the areas you picked (${where}).`);
    } else {
      score += distance ?? 7;
      if (distance === undefined) {
        risks.push("Check where the work is: the notice doesn't say exactly.");
      }
    }
  } else {
    score += distance ?? 10;
  }
  if (fit?.travel === "far") {
    risks.push("A long way from you. Allow for travel or staying over.");
    cap = CHECK_FIRST;
  }

  // Only local firms can bid. A postcode can't prove it either way near a boundary,
  // so the firm always checks, and it only counts as a good fit when it's close.
  if (opp.local_only) {
    const near = isBasedNear(
      opp.local_only,
      profile.registered_address?.postcode,
    );
    risks.push(
      `${localOnlyText(opp.local_only)} ${
        near === "far"
          ? "Your address looks to be outside it."
          : "Check yours counts."
      }`,
    );
    if (near !== "near") cap = Math.min(cap, near === "far" ? 45 : 79);
  }

  // Size
  const size = jobSize(opp);
  const { min_contract_value: min, max_contract_value: max } = profile;
  if (!size) {
    score += 5;
    risks.push("The buyer hasn't given a value. Check the size of the job.");
  } else {
    const perYear =
      size.yearly < size.total
        ? `${pounds(size.total)}, about ${pounds(size.yearly)} a year`
        : pounds(size.total);
    if (min && size.total < min) {
      risks.push(
        `Below your smallest job: ${pounds(size.total)}, and you said ${pounds(min)}.`,
      );
    } else if (max && size.yearly > max) {
      if (size.shared) score += 5;
      risks.push(
        size.shared
          ? `The total is ${perYear}, but it covers more than one job or firm. Check how big your part would be.`
          : `Above your biggest job: ${perYear}, and you said ${pounds(max)}.`,
      );
    } else {
      score += 15;
      if (min || max) reasons.push("The size of job you want");
    }
    // Buyers often want a turnover of about twice the yearly value.
    if (
      profile.annual_turnover &&
      !size.shared &&
      size.yearly > profile.annual_turnover * 0.5
    ) {
      risks.push(
        `Big next to your turnover: ${perYear}. Buyers often want a turnover of twice the yearly value.`,
      );
      missingRequirements.push(
        "Check the smallest turnover the buyer will accept.",
      );
    }
  }

  // The notice's figure may be missing, or cover more than one firm's part.
  if (fit?.size === "big" && !(max && size && size.yearly <= max)) {
    risks.push("It looks big for a firm your size. Check how much you'd do.");
    cap = Math.min(cap, CHECK_FIRST);
  }

  // The work: filed under it, or named in the title
  const trade = [...profile.keywords, ...profile.services];
  const cpv = matchCpvCodes(opp.cpv_codes ?? [], profile.cpv_codes);
  const heritage = doesHeritage(profile) && isHeritageRoofWork(opp);
  if (fit) {
    score += WORK_POINTS[fit.work];
    const note = fit.work_note.trim();
    if (fit.work === "none") {
      risks.push("It doesn't look like your kind of work.");
      cap = Math.min(cap, 20);
    } else if (fit.work === "minor") {
      risks.push("Your kind of work is only a small part of it.");
    } else {
      // First, because Home shows only one.
      reasons.unshift(
        note ||
          (fit.work === "main"
            ? "The kind of work you do"
            : "Partly your kind of work"),
      );
    }
    risks.push(
      ...fit.watch
        .map((w) => w.trim())
        .filter(Boolean)
        .slice(0, 2),
    );
  } else if (
    cpv.within.length > 0 ||
    trade.some((term) => mentionsTerm(name, term))
  ) {
    score += 30;
    reasons.push("The kind of work you do");
  } else if (heritage) {
    score += 20;
    reasons.push("Includes roof work on a church or listed building");
  } else if (cpv.broader.length > 0) {
    score += 20;
    reasons.push("In a wider category that includes your work");
  } else if (profile.cpv_codes.length > 0) {
    risks.push(
      "Check it includes your kind of work: the title doesn't say so.",
    );
  }

  // Sectors are counted here so they can add to a match but not make one.
  const terms = [...new Set([...trade, ...profile.sectors])];
  const mentioned = terms.filter((term) => mentionsTerm(text, term));
  const named = mentioned.filter((term) => mentionsTerm(name, term)).length;
  if (!fit) {
    score += Math.min(
      20,
      named * 10 + Math.min(10, (mentioned.length - named) * 5),
    );
    if (mentioned.length > 0) {
      reasons.push(
        `Mentions ${mentioned.slice(0, 5).join(", ").toLowerCase()}`,
      );
    }
  }

  // Preferred buyer
  const buyer = opp.buyer_name?.toLowerCase();
  if (
    buyer &&
    profile.preferred_buyers.some((b) => buyer.includes(b.toLowerCase()))
  ) {
    score += 5;
    reasons.push("One of your preferred buyers");
  }

  // What the notice says a firm must already have
  const mustHaves = fit
    ? checkNotice(fit.must_haves, profile, {
        today: ukDay(),
        deadline: opp.deadline_at,
      })
    : [];
  for (const { label, status, detail, group } of mustHaves) {
    const line = [`They ask for ${label}.`, detail].filter(Boolean).join(" ");
    if (status === "meets")
      reasons.push(`You have what they ask for: ${label}`);
    else if (status === "short") {
      risks.push(line);
      cap = Math.min(cap, CHECK_FIRST);
    } else {
      missingRequirements.push(line);
      // As far as we know they don't have it, so it can't be called a good fit.
      if (group.startsWith("accreditation")) cap = Math.min(cap, ALMOST);
    }
  }
  const asksCover = mustHaves.some((m) => /liability|indemnity/.test(m.group));

  // Insurance: point out a gap when the notice asks for it and none is on file.
  if (!asksCover && /insurance|indemnity|liability/i.test(text)) {
    const ins = profile.insurance;
    const hasCover = Boolean(
      ins &&
      (ins.professional_indemnity ||
        ins.public_liability ||
        ins.employers_liability),
    );
    if (hasCover) {
      risks.push("It asks about insurance. Check your cover is enough.");
    } else {
      missingRequirements.push(
        "It asks about insurance. Add your cover to My business.",
      );
    }
  }

  // Certificates
  const evidenceScore =
    Math.min(10, profile.certifications.length * 3) +
    Math.min(10, profile.accreditations.length * 3);
  if (
    evidenceScore === 0 &&
    !mustHaves.some((m) => m.group.startsWith("accreditation"))
  ) {
    missingRequirements.push(
      "Check whether they ask for a safety certificate, such as CHAS. You haven't added any.",
    );
  }

  // Time left
  const days = opp.deadline_at ? jobDaysLeft(opp.deadline_at) : null;
  if (days === null) {
    score += 5;
    risks.push("The notice doesn't give a deadline.");
  } else if (days < 0) {
    risks.push("The deadline has passed.");
    cap = Math.min(cap, 30);
  } else if (days < 7) {
    risks.push(`Closes very soon: ${days} day${days === 1 ? "" : "s"} left.`);
    cap = Math.min(cap, 50);
  } else if (days <= 21) {
    score += 8;
    reasons.push(`${days} days left`);
  } else {
    score += 15;
    reasons.push(`Plenty of time: ${days} days left`);
  }

  // What the firm asked us to leave out
  for (const word of profile.excluded_keywords) {
    if (!mentionsTerm(text, word)) continue;
    risks.push(`Mentions “${word}”, which you asked to leave out.`);
    cap = Math.min(cap, 20);
  }
  const no = whyNot(opp, profile);
  if (no) cap = Math.min(cap, 20);
  if (no?.about === "buyer") risks.push("From a buyer you asked to leave out.");
  if (no?.about === "kind") {
    risks.push(`${no.label} work, which isn't a kind you picked.`);
  }
  if (outsideArea) cap = Math.min(cap, 35);

  score = Math.max(0, Math.min(cap, Math.round(score)));

  const readinessScore = Math.max(
    0,
    Math.min(100, Math.round(score * 0.7 + Math.min(20, evidenceScore) * 1.5)),
  );

  return {
    fitScore: score,
    readinessScore,
    recommendedAction: recommendAction(score),
    reasons,
    risks,
    missingRequirements,
    relevant:
      heritage ||
      cpv.within.length > 0 ||
      // For a scaffolder, "Roof works and other special trade work" but not
      // "Building work". Roofers need the notice to say so, which is below.
      (!doesFocusTrade(profile) &&
        cpv.broader.some((code) => cpvPrefix(code).length > 3)) ||
      trade.some((term) => mentionsTerm(name, term)) ||
      (doesFocusTrade(profile) && describesRoofWork(opp)) ||
      profile.cpv_codes.length + terms.length === 0,
    leftOut:
      no?.about ??
      (outsideArea ? "area" : fit?.work === "none" ? "work" : null),
  };
}

export function scoringResultToMatchRow(
  result: ScoringResult,
  opportunityId: string,
  orgId: string,
): Omit<OpportunityMatchRow, "id" | "created_at"> {
  return {
    opportunity_id: opportunityId,
    org_id: orgId,
    fit_score: result.fitScore,
    readiness_score: result.readinessScore,
    recommended_action: result.recommendedAction,
    reasons: result.reasons,
    risks: result.risks,
    missing_requirements: result.missingRequirements,
  };
}
