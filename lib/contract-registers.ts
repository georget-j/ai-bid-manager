// Contracts that councils list in their own registers, with end dates that the
// official notices leave out. Copied by hand, because every council publishes its
// register in its own way. To add one, or read one again: docs/SOURCE_CATALOG.md.

import type { ComingJob } from "@/lib/coming-up";

const ENDING_WITHIN_DAYS = 365;

interface RegisterEntry {
  id: string;
  title: string;
  buyer: string;
  place: string;
  region: string;
  registerUrl: string;
  /** The day we read the register. */
  readOn: string;
  contracts: Array<{ heldBy: string; value: number; ends: string }>;
}

const REGISTERS: RegisterEntry[] = [
  {
    id: "islington-roofing-repairs",
    title: "Roofing repairs and maintenance works",
    buyer: "Islington Council",
    place: "London",
    region: "UKI43",
    // July to September 2026.
    registerUrl:
      "https://www.islington.gov.uk/~/media/sharepoint-lists/public-records/procurement/information/adviceandinformation/20262027/1-april-2026-to-31-march-2027-contracts-quarter-2--july-to-september.csv",
    readOn: "2026-12-27",
    contracts: [
      {
        heldBy: "Griffin Scaffolding London Ltd",
        value: 326_120.54,
        ends: "2027-03-16",
      },
      {
        heldBy: "John McGuinness Roofing Contractors Ltd",
        value: 136_473.04,
        ends: "2027-06-01",
      },
      {
        heldBy: "C and R Building Solutions Ltd",
        value: 171_083.74,
        ends: "2027-06-01",
      },
      { heldBy: "Lura Constructions Ltd", value: 43_748.1, ends: "2027-06-01" },
      {
        heldBy: "Herts Heritage Building and Roofing Ltd",
        value: 1_657_718.81,
        ends: "2027-07-13",
      },
    ],
  },
];

/** Contracts on a register that end within a year. Ended ones drop off. */
export function endingOnRegisters(now = new Date()): ComingJob[] {
  return REGISTERS.flatMap((entry): ComingJob[] => {
    const left = entry.contracts
      .filter((c) => {
        const days = (Date.parse(c.ends) - now.getTime()) / 86_400_000;
        return days > 0 && days <= ENDING_WITHIN_DAYS;
      })
      .sort((a, b) => a.ends.localeCompare(b.ends));
    if (left.length === 0) return [];
    return [
      {
        id: entry.id,
        title: entry.title,
        buyer: entry.buyer,
        place: entry.place,
        scottish: false,
        value: Math.round(left.reduce((sum, c) => sum + c.value, 0)),
        noticeUrl: entry.registerUrl,
        region: entry.region,
        kind: "ending",
        published: entry.readOn,
        opens: null,
        starts: null,
        ends: left[0].ends,
        ...(left.length > 1 && { lastEnds: left.at(-1)!.ends }),
        heldBy: left.map((c) => c.heldBy),
      },
    ];
  });
}
