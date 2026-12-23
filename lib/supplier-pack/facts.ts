// What the firm told us for its supplier pack, as facts the drafting step can
// quote next to its business profile (lib/profile-facts.ts).

import { PROFILE_CHUNK_ID, profileChunk } from "@/lib/profile-facts";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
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

export function packFacts(pack: SupplierPack): string[] {
  return [
    // The client's contact is left out: it belongs only where a buyer asks.
    ...pack.past_jobs.map((job) => `Past job: ${jobLine(job)}`),
    ...(pack.reportable_accidents != null
      ? [
          `Accidents reported to the HSE in the last three years: ${pack.reportable_accidents}.`,
        ]
      : []),
    ...POLICIES.flatMap((policy) =>
      practicesOf(policy)
        .filter((p) => pack.practices.includes(p.id))
        .map((p) => `How we work: ${p.text}`),
    ),
  ];
}

/** Everything the firm typed about itself, as one source for its answers. */
export function firmChunk(
  profile: OrganisationProfileRow | null,
  pack: SupplierPack,
): RetrievedChunk | null {
  const chunk = profileChunk(profile);
  const facts = packFacts(pack);
  if (!chunk || facts.length === 0) return chunk;
  return {
    ...chunk,
    id: PROFILE_CHUNK_ID,
    content: `${chunk.content}\n${facts.join("\n")}`,
  };
}
