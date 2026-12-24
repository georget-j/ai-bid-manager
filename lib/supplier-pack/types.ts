/** What each photo shows. Heritage registers and many forms ask for all three. */
export const PHOTO_STAGES = ["Before", "During", "After"] as const;
export type PhotoStage = (typeof PHOTO_STAGES)[number];

/** The picture itself is in storage. See lib/job-photos.ts. */
export interface JobPhoto {
  id: string;
  stage: PhotoStage;
  width: number;
  height: number;
}

export const LISTINGS = [
  "Grade I listed",
  "Grade II* listed",
  "Grade II listed",
  "Category A listed",
  "Category B listed",
  "Category C listed",
] as const;

export const MAX_JOBS = 30;
export const MAX_JOB_PHOTOS = 4;
/** The most jobs one bid shows. */
export const MAX_SHOWN_JOBS = 5;

export interface PastJob {
  /** Always set on jobs read with getSupplierPack. */
  id?: string;
  client: string;
  work: string;
  value?: string;
  /** Free text such as "March 2025": people remember the month, not the day. */
  finished?: string;
  /** "Primary school, open during the work" */
  building?: string;
  /** "420 m² of single ply on new insulation" */
  roof?: string;
  listing?: string;
  architect?: string;
  /** Something that went wrong or was hard, and what the firm did. */
  problem?: string;
  /** The client's own words, and who said them. */
  quote?: string;
  quote_by?: string;
  photos?: JobPhoto[];
  contact_name?: string;
  contact_details?: string;
}

export type ListStatus = "applied" | "joined";

/** One firm's row in supplier_packs, without the logo's bytes. */
export interface SupplierPack {
  brand_colour: string | null;
  responsible_person: string | null;
  responsible_role: string | null;
  practices: string[];
  own_policies: string[];
  documents_ready: string[];
  past_jobs: PastJob[];
  /** Accidents reported to the HSE in the last three years. */
  reportable_accidents: number | null;
  /** Any HSE enforcement in the last five years. */
  enforcement_action: boolean | null;
  list_progress: Record<string, ListStatus>;
}

export const EMPTY_PACK: SupplierPack = {
  brand_colour: null,
  responsible_person: null,
  responsible_role: null,
  practices: [],
  own_policies: [],
  documents_ready: [],
  past_jobs: [],
  reportable_accidents: null,
  enforcement_action: null,
  list_progress: {},
};
