// What the firm told us for its supplier pack, as facts the drafting step can
// quote next to its business profile (lib/profile-facts.ts).

import { PROFILE_CHUNK_ID, profileChunk } from "@/lib/profile-facts";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import {
  firmSafetyBody,
  nameSafetyBody,
  type SafetyBody,
} from "@/lib/safety-body";
import type { RetrievedChunk } from "@/lib/schema";
import { POLICIES, practicesOf } from "./policies";
import type { PastJob, SupplierPack } from "./types";

/** "Re-roofed 12 flats for Ribble Homes, £128,000, finished March 2025." */
export function jobLine(job: PastJob): string {
  return `${[
    `${job.work} for ${job.client}`,
    job.value,
    job.finished && `finished ${job.finished}`,
  ]
    .filter(Boolean)
    .join(", ")}.`;
}

/** Everything we know about a job, for a draft to choose from. */
function jobFact(job: PastJob): string {
  const end = (text: string) => text.trim().replace(/[.\s]*$/, ".");
  return [
    jobLine(job),
    job.building && `Building: ${end(job.building)}`,
    job.listing && `${job.listing} building.`,
    job.roof && `Roof and materials: ${end(job.roof)}`,
    job.architect && `Architect or surveyor: ${end(job.architect)}`,
    job.problem && `A problem and how we dealt with it: ${end(job.problem)}`,
    job.quote &&
      `What the client said: "${job.quote}"${job.quote_by ? `, ${end(job.quote_by)}` : ""}`,
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s*\n\s*/g, " ");
}

/** The jobs picked for a bid, in the order they were picked. */
export function pickJobs(jobs: PastJob[], ids: string[]): PastJob[] {
  return ids.flatMap((id) => jobs.find((job) => job.id === id) ?? []);
}

export function packFacts(
  pack: SupplierPack,
  safetyBody: SafetyBody,
  shownJobs: string[] = [],
): string[] {
  const shown = pickJobs(pack.past_jobs, shownJobs);
  return [
    // The client's contact is left out: it belongs only where a buyer asks.
    // Once the firm picks jobs for a bid, its answers don't mention the others.
    ...(shown.length > 0 ? shown : pack.past_jobs).map(
      (job) => `Past job: ${jobFact(job)}`,
    ),
    ...(pack.reportable_accidents != null
      ? [
          `Accidents reported to ${safetyBody} in the last three years: ${pack.reportable_accidents}.`,
        ]
      : []),
    ...POLICIES.flatMap((policy) =>
      practicesOf(policy)
        .filter((p) => pack.practices.includes(p.id))
        .map((p) => `How we work: ${nameSafetyBody(p.text, safetyBody)}`),
    ),
  ];
}

/** Everything the firm typed about itself, as one source for its answers. */
export function firmChunk(
  profile: OrganisationProfileRow | null,
  pack: SupplierPack,
  /** Ids of the past jobs picked for this bid. None means any of them. */
  shownJobs: string[] = [],
): RetrievedChunk | null {
  const chunk = profileChunk(profile);
  const facts = packFacts(pack, firmSafetyBody(profile), shownJobs);
  if (!chunk || facts.length === 0) return chunk;
  return {
    ...chunk,
    id: PROFILE_CHUNK_ID,
    content: `${chunk.content}\n${facts.join("\n")}`,
  };
}
