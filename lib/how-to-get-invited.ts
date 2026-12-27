// How a roofer gets asked to price work for a buyer, where the buyer says so on its
// own site. Mostly London, where few roofing jobs are openly advertised. Every line
// was read on the page it links to, on 27 December 2026.

import { buyerKey } from "@/lib/buyers-near";

export interface WayIn {
  text: string;
  linkText: string;
  url: string;
}

/** Tested against buyerKey(name): lower case, with only letters and numbers. */
const WAYS: Array<{ buyer: RegExp; way: WayIn }> = [
  {
    buyer: /\bwandsworth\b/,
    way: {
      text: "It finds firms through Constructionline for building work up to £1.5 million, so join that first.",
      linkText: "How Wandsworth picks firms",
      url: "https://www.wandsworth.gov.uk/business-and-licensing/procurement/how-we-advertise-contract-opportunities/",
    },
  },
  {
    buyer: /\bsouthwark\b/,
    way: {
      text: "It picks from its approved list for building work up to £4.3 million. Get SafeContractor approval, ask them to add you to Southwark’s list, and register free on the London Tenders Portal.",
      linkText: "Southwark’s guide",
      url: "https://www.southwark.gov.uk/sites/default/files/2026-01/How%20to%20do%20business%20with%20Southwark%20Council%20Jan%202026.pdf",
    },
  },
  {
    buyer: /\benfield\b/,
    way: {
      text: "For work from £5,001 to £500,000 it asks for three quotes, and looks for two local firms first. If you are based nearby, say so.",
      linkText: "Enfield’s buying rules",
      url: "https://www.enfield.gov.uk/__data/assets/pdf_file/0015/5442/Contract-procedure-rules-nov-25-Business-and-licensing.pdf",
    },
  },
  {
    buyer: /\blondon (fire brigade|fire commissioner|construction programme)\b/,
    way: {
      text: "It has let roof jobs through the London Construction Programme’s Minor Works list, which has a roofing category and takes new firms at any time.",
      linkText: "Join that list",
      url: "https://londonconstructionprogramme.co.uk/join-us/become-supplier",
    },
  },
  {
    // The other authorities named on the portal's front page.
    buyer:
      /^(?=.*\b(london borough|royal borough|council|city of london|corporation)\b).*\b(bexley|brent|bromley|city of london|croydon|ealing|greenwich|hackney|hammersmith|haringey|harrow|hounslow|islington|kingston upon thames|lewisham|merton|redbridge|richmond upon thames|sutton(?! coldfield)|tower hamlets|waltham forest)\b/,
    way: {
      text: "It uses the London Tenders Portal. Registering is free, and it emails you jobs that match.",
      linkText: "Register on the portal",
      url: "https://www.londontenders.org/",
    },
  },
];

export function wayIn(buyer: string): WayIn | null {
  const key = buyerKey(buyer);
  return WAYS.find((w) => w.buyer.test(key))?.way ?? null;
}
