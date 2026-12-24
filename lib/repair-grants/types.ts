export type Building = "church" | "school" | "other";

export type GrantListName = "heritage-fund" | "school-condition";

/** One building given money for work that includes its roof. */
export interface RepairGrant {
  id: string;
  list_name: GrantListName;
  building: Building;
  recipient: string;
  project: string;
  /** What the applicant said about the roof. */
  roof_work: string | null;
  council: string | null;
  /** One of the places on the profile. */
  region: string | null;
  amount: number | null;
  /** ISO date. */
  awarded_on: string;
}

export interface GrantList {
  name: GrantListName;
  displayName: string;
  /** Raise when the reading changes in a way that matters for stored rows. */
  version: number;
  /** The files to read now. Their addresses change with each edition. */
  findFiles(now: Date): Promise<GrantFile[]>;
  /** The roof jobs in one file. Throws if it isn't laid out as we expect. */
  read(file: Buffer, about: GrantFile, now: Date): RepairGrant[];
}

export interface GrantFile {
  url: string;
  /** ISO date the awards were announced, when the file doesn't say. */
  announced?: string;
}
