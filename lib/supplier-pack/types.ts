export interface PastJob {
  client: string;
  work: string;
  value?: string;
  /** Free text such as "March 2025": people remember the month, not the day. */
  finished?: string;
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
