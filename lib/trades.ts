// The trades the product is aimed at, and what each one means to the matcher.
// Picking a trade on the profile fills in these values; the user can still edit
// them. Nothing extra is stored: the chosen trades are read back from the CPV
// codes already on the profile.
//
// To add a trade, add an entry here. The profile picker and the "Trade" filter
// on Find tenders both read this list. The first CPV code is the trade's main
// one: it identifies the trade and is what the filter searches by, so it must
// be unique to that trade.

import { cpvPrefix } from "@/lib/procurement/cpv";

export interface Trade {
  id: string;
  label: string;
  cpvCodes: [string, ...string[]];
  services: string[];
  keywords: string[];
}

export const TRADES: Trade[] = [
  {
    id: "scaffolding",
    label: "Scaffolding",
    cpvCodes: ["45262100"],
    services: ["Scaffolding"],
    keywords: ["scaffold", "temporary works", "access tower"],
  },
  {
    id: "general-building",
    label: "General building",
    cpvCodes: ["45210000", "45262700", "45453000"],
    services: ["Building work", "Refurbishment"],
    keywords: [
      "building works",
      "extension",
      "refurbishment",
      "void properties",
    ],
  },
  {
    id: "roofing",
    label: "Roofing",
    cpvCodes: ["45261000"],
    services: ["Roofing"],
    keywords: ["roof", "reroof", "guttering"],
  },
  {
    id: "electrical",
    label: "Electrical",
    cpvCodes: ["45310000", "50711000"],
    services: ["Electrical installation"],
    keywords: ["electrical", "rewire", "EICR", "lighting"],
  },
  {
    id: "plumbing-heating",
    label: "Plumbing and heating",
    cpvCodes: ["45330000", "50720000"],
    services: ["Plumbing", "Heating"],
    keywords: ["plumbing", "heating", "boiler", "gas servicing"],
  },
  {
    id: "joinery",
    label: "Joinery, windows and doors",
    cpvCodes: ["45420000"],
    services: ["Joinery", "Carpentry"],
    keywords: ["joinery", "carpentry", "windows", "fire doors"],
  },
  {
    id: "painting",
    label: "Painting and decorating",
    cpvCodes: ["45442000"],
    services: ["Painting and decorating"],
    keywords: ["painting", "decorating", "redecoration"],
  },
  {
    id: "plastering",
    label: "Plastering",
    cpvCodes: ["45410000"],
    services: ["Plastering"],
    keywords: ["plastering", "rendering"],
  },
  {
    id: "flooring",
    label: "Flooring and tiling",
    cpvCodes: ["45430000"],
    services: ["Flooring", "Tiling"],
    keywords: ["flooring", "tiling"],
  },
  {
    id: "insulation",
    label: "Insulation",
    cpvCodes: ["45320000"],
    services: ["Insulation"],
    keywords: ["insulation", "retrofit", "cladding"],
  },
  {
    id: "groundworks",
    label: "Groundworks and paving",
    cpvCodes: ["45112000", "45233000"],
    services: ["Groundworks", "Paving"],
    keywords: ["groundworks", "paving", "drainage", "resurfacing"],
  },
  {
    id: "demolition",
    label: "Demolition",
    cpvCodes: ["45111000"],
    services: ["Demolition"],
    keywords: ["demolition", "site clearance", "strip out"],
  },
  {
    id: "fencing",
    label: "Fencing",
    cpvCodes: ["45340000"],
    services: ["Fencing"],
    keywords: ["fencing", "railings", "gates"],
  },
  {
    id: "grounds-maintenance",
    label: "Grounds maintenance",
    cpvCodes: ["77310000", "45112700"],
    services: ["Grounds maintenance", "Landscaping"],
    keywords: ["grounds maintenance", "landscaping", "grass cutting"],
  },
];

/** The value the Find tenders filter searches by. */
export function tradeSearchPrefix(trade: Trade): string {
  return cpvPrefix(trade.cpvCodes[0]);
}

/** Trades whose main CPV code is on the profile. */
export function selectedTrades(cpvCodes: string[]): Trade[] {
  const chosen = new Set(cpvCodes.map(cpvPrefix));
  return TRADES.filter((t) => chosen.has(cpvPrefix(t.cpvCodes[0])));
}

export interface TradeFields {
  cpv_codes: string[];
  services: string[];
  keywords: string[];
}

/**
 * Adds or removes one trade's values, leaving everything else the user entered
 * alone. Removing keeps any value another selected trade also uses.
 */
export function toggleTrade(fields: TradeFields, tradeId: string): TradeFields {
  const trade = TRADES.find((t) => t.id === tradeId);
  if (!trade) return fields;
  const selected = selectedTrades(fields.cpv_codes);
  const removing = selected.includes(trade);
  const others = selected.filter((t) => t !== trade);

  const apply = (
    current: string[],
    own: string[],
    usedByOthers: string[],
  ): string[] => {
    const key = (v: string) => v.toLowerCase();
    if (removing) {
      const kept = new Set(usedByOthers.map(key));
      const drop = new Set(own.map(key).filter((v) => !kept.has(v)));
      return current.filter((v) => !drop.has(key(v)));
    }
    const have = new Set(current.map(key));
    return [...current, ...own.filter((v) => !have.has(key(v)))];
  };

  return {
    cpv_codes: apply(
      fields.cpv_codes,
      trade.cpvCodes,
      others.flatMap((t) => t.cpvCodes),
    ),
    services: apply(
      fields.services,
      trade.services,
      others.flatMap((t) => t.services),
    ),
    keywords: apply(
      fields.keywords,
      trade.keywords,
      others.flatMap((t) => t.keywords),
    ),
  };
}
