// Places to find work that the app doesn't search itself, checked by hand.
// These are links, not connectors: some need a login, some block automated
// reading, and some haven't given permission for it.
//
// When you add or re-check an entry, open the page and update CHECKED_ON.

export const CHECKED_ON = "2026-12-22";

export interface Portal {
  name: string;
  url: string;
  area: string;
  what: string;
  how: string;
}

/** Join once, then get invited to compete for each job. */
export const SUPPLIER_LISTS: Portal[] = [
  {
    name: "Roofing & Associated Works Dynamic Market",
    url: "https://www.procurementforhousing.co.uk/framework/roofing-associated-works-dynamic-market/",
    area: "England, Wales and Northern Ireland",
    what: "Roofing for housing associations, councils and other public bodies.",
    how: "Open to new firms until February 2036. Apply from the page.",
  },
  {
    name: "Capital Works and Decarbonisation Dynamic Markets",
    url: "https://www.inprova.com/dynamic-markets/",
    area: "See each market",
    what: "Refurbishment, retrofit and low-carbon building work.",
    how: "Open to new firms at any time. Apply through a Panacea account.",
  },
  {
    name: "Chelmsford building maintenance and works",
    url: "https://www.chelmsford.gov.uk/business/procurement-and-supplying-the-council/dynamic-purchasing-system-for-building-maintenance-and-works/",
    area: "Chelmsford City Council",
    what: "Reactive and planned maintenance, minor works and groundworks.",
    how: "Apply at any time through a free Delta eSourcing account.",
  },
];

/** Sites to search yourself. */
export const PORTALS: Portal[] = [
  {
    name: "ProContract",
    url: "https://procontract.due-north.com/Opportunities/Index",
    area: "Mostly England",
    what: "Used by many councils. Some of its notices don't reach Find a Tender.",
    how: "Browse without an account. Filter by region and keyword.",
  },
  {
    name: "Delta eSourcing",
    url: "https://www.delta-esourcing.com/",
    area: "UK",
    what: "Used by councils, housing associations and other public bodies.",
    how: "Free supplier account needed.",
  },
  {
    name: "myTenders",
    url: "https://www.mytenders.co.uk/",
    area: "UK",
    what: "Contract notices published by public bodies.",
    how: "Free supplier account.",
  },
  {
    name: "eTendersNI",
    url: "https://etendersni.gov.uk/epps/home.do",
    area: "Northern Ireland",
    what: "Northern Ireland government departments and public bodies.",
    how: "Search without an account. Register to respond.",
  },
  {
    name: "CompeteFor",
    url: "https://www.competefor.com/",
    area: "UK",
    what: "Subcontract work on large projects, including new housing and refurbishment.",
    how: "Free supplier account.",
  },
  {
    name: "HS2 supply chain",
    url: "https://www.hs2.org.uk/suppliers/indirect-contract-opportunities?dir=desc",
    area: "HS2 route",
    what: "Subcontract packages from HS2's main contractors, live and past.",
    how: "Browse without an account. Apply through CompeteFor.",
  },
];
