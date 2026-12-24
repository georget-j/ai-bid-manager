// The sites buyers use to hand out tender documents and take bids. Most need an
// account, and the firm must use its own: we don't sign in for anyone. So we say
// which site a job is on, how to sign up, and where the files are once inside.
//
// Facts come from each site's own pages and from buyers' guides (`source`), read
// on 24 December 2026. Leave out what a source doesn't say. Safe to import anywhere.

import type { NormalizedDocument } from "@/lib/procurement/types";

export interface BuyerSite {
  id: string;
  name: string;
  /** A job's link belongs to this site when its host ends with one of these. */
  hosts: string[];
  /** The front page. Left out when each buyer has its own. */
  home?: string;
  /** Where to sign up. Left out when it starts from the job's own link. */
  signUp?: string;
  who: string;
  /** Only when a source says so. */
  free: boolean;
  steps: string[];
  getFiles: string[];
  help?: string;
  /** Files and notices open without an account. */
  openPages?: boolean;
  source: string;
}

const JAGGAER_FILES = [
  "Sign in and open the list of ITTs (or PQQs) open to all suppliers.",
  "Open this job and choose Express Interest.",
  "Open Buyer Attachments and choose Mass Download to get every file at once.",
];

export const BUYER_SITES: BuyerSite[] = [
  {
    id: "pcs",
    name: "Public Contracts Scotland",
    hosts: ["publiccontractsscotland.gov.uk"],
    home: "https://www.publiccontractsscotland.gov.uk/",
    signUp:
      "https://www.publiccontractsscotland.gov.uk/Register/Register_Start.aspx",
    who: "Councils and housing associations across Scotland",
    free: true,
    steps: [
      "Choose to register as a supplier.",
      "Use your firm's legal name, and an email address the whole office can see.",
      "Set up an alert for roofing while you're there.",
    ],
    getFiles: [
      "Sign in and open this job.",
      "Record your interest, so the buyer can tell you about changes.",
      "Download the files listed on the notice.",
    ],
    help: "0800 222 9003",
    openPages: true,
    source:
      "https://supplierjourney.scot/supplier-journey/prepare/understand-market/public-contracts-scotland-pcs",
  },
  {
    id: "pcs-tender",
    name: "Public Contracts Scotland Tender",
    hosts: ["publictendersscotland.publiccontractsscotland.gov.uk"],
    home: "https://www.publictendersscotland.publiccontractsscotland.gov.uk/",
    who: "Larger Scottish jobs",
    free: false,
    steps: [
      "This is separate from Public Contracts Scotland, so you need a login for each.",
      "Register as a supplier. The Supplier Registration Guide is under Further Assistance for Suppliers.",
      "Pair the two accounts if you use both, so one sign-in opens both.",
    ],
    getFiles: [
      "Sign in and open ITTs (or PQQs), then Open to All Suppliers.",
      "Search by the project code in the notice.",
      "Open the job and choose Express Interest, at the top right. The files are under Supplier Attachments.",
    ],
    source:
      "https://www.publictendersscotland.publiccontractsscotland.gov.uk/esop/pts-host/public/pts/attach/supplier_help_file/find_and_express_interest_ITT_PQQ.pdf",
  },
  {
    id: "delta",
    name: "Delta",
    hosts: ["delta-esourcing.com", "kentbusinessportal.org.uk"],
    home: "https://www.delta-esourcing.com/",
    signUp:
      "https://www.delta-esourcing.com/delta/signup.html?userType=supplier",
    who: "Housing associations, and councils in Kent",
    free: true,
    steps: [
      "Fill in your name, email, address, number of staff and turnover.",
      "Join the free Select community. The paid upgrade is optional.",
      "Accept the terms. The marketing emails box is optional.",
    ],
    getFiles: [
      "Sign in and open Response Manager, then View Invites and Responses.",
      "Enter the job's access code. The job appears under Opportunity.",
      "Open the job to download its documents. They often come as one ZIP file.",
    ],
    help: "0800 923 9236 or helpdesk@delta-esourcing.com",
    source: "https://delta-esourcing.com/?p=7396",
  },
  {
    id: "in-tend",
    name: "In-tend",
    hosts: ["in-tendhost.co.uk", "in-tend.co.uk"],
    who: "Housing associations, universities and some councils",
    free: false,
    steps: [
      "Choose Register on the buyer's In-tend page.",
      "Fill in your company, contact and main user details. Yellow boxes must be filled.",
      "Under Business Classifications, search for roofing and press + to add it.",
      "Choose Register My Company, then wait for the email with your login. One buyer says this can take 48 hours.",
    ],
    getFiles: [
      "Open Tenders, then Current, then View Details on this job.",
      "Choose Express Interest.",
      "Go to Tenders, then My Tenders, then View Details. The files are under Tender Documents Received.",
    ],
    help: "0844 272 8810 (calls cost extra) or support@in-tend.co.uk",
    source:
      "https://www.surrey.ac.uk/sites/default/files/in-tend-supplier-guide.pdf",
  },
  {
    id: "procontract",
    name: "ProContract",
    hosts: [
      "due-north.com",
      "the-chest.org.uk",
      "supplyingthesouthwest.org.uk",
    ],
    home: "https://procontract.due-north.com/",
    signUp: "https://procontract.due-north.com/Register",
    who: "Councils across England",
    free: true,
    steps: [
      "Enter your firm's name and email, then your company number and VAT number. Put N/A if you don't have one.",
      "Choose roofing as a category, and the regions you work in.",
      "Send the form, then wait for the email saying you're accepted. You can't sign in before that.",
    ],
    getFiles: [
      "Sign in and choose Find Opportunities, then open this job.",
      "Choose Register interest in this opportunity.",
      "From your home page, open the job under Activities, then Open Event. The files are under attachments.",
    ],
    help: "suppliersupport@proactis.com",
    source:
      "https://huntingdonshire.gov.uk/media/2800/procontract-supplier-guide.pdf",
  },
  {
    id: "etenderwales",
    name: "eTenderWales",
    hosts: [
      "etenderwales.bravosolution.co.uk",
      "etenderwales.ukp.app.jaggaer.com",
    ],
    home: "https://etenderwales.ukp.app.jaggaer.com/",
    who: "Councils and housing associations in Wales",
    free: true,
    steps: [
      "Choose the link for suppliers who aren't registered yet.",
      "Fill in your firm's details and your own, then Save.",
      "Two emails follow, one with your user name and one with a temporary password.",
    ],
    getFiles: JAGGAER_FILES,
    help: "0800 069 8634",
    source: "https://www.bridgend.gov.uk/media/mfzafve0/etenderwales-guide.pdf",
  },
  {
    id: "jaggaer",
    name: "Jaggaer",
    hosts: ["app.jaggaer.com", "bravosolution.co.uk"],
    who: "Government departments and some large councils",
    free: false,
    steps: [
      "Choose the register link on the buyer's sign-in page.",
      "Fill in your firm's details. Boxes with a star must be filled.",
      "Your password comes by email. Change it when you first sign in.",
    ],
    getFiles: JAGGAER_FILES,
    source:
      "https://assets.publishing.service.gov.uk/media/62bc10a9d3bf7f291ef75d24/Jaggaer_Supplier_Guide_V3.pdf",
  },
  {
    id: "eu-supply",
    name: "Mercell (EU-Supply)",
    hosts: ["eu-supply.com"],
    home: "https://uk.eu-supply.com/",
    who: "Yorkshire councils (YORtender) and others",
    free: true,
    steps: [
      "Choose new supplier registration.",
      "Fill in your company contact, then the person who will run the account. A DUNS number is optional.",
      "If it says your firm is already registered, stop and email support. It won't allow two accounts.",
    ],
    getFiles: [
      "Sign in and open this job from the list of published tenders.",
      "Choose Accept to take part.",
      "Download the documents from the job.",
    ],
    help: "uksupport@eusupply.com",
    source:
      "https://www.ntu.ac.uk/media/documents/supplier-guidance-eu-supply.pdf",
  },
  {
    id: "panacea",
    name: "Panacea",
    hosts: ["panacea-software.com", "sourceeastmidlands.org"],
    who: "Councils in the East Midlands, and some housing buyers",
    free: false,
    steps: [
      "Choose Request a new account on the buyer's sign-in page, and enter your work email.",
      "Open the email it sends and choose Supplier. Sole traders use their own or trading name.",
      "Watch for two more emails, and check your junk folder. The first link lasts 24 hours and the second one hour.",
    ],
    getFiles: [
      "Sign in and open this job.",
      "Under Participate, choose Register Interest, then Participate.",
      "Open Documents to download the files.",
    ],
    help: "020 7976 0116 or support@panacea-software.com",
    source:
      "https://panaceaapplications.freshdesk.com/support/solutions/articles/15000056847",
  },
  {
    id: "proactis",
    name: "Proactis Supplier Portal",
    hosts: ["proactisp2p.com"],
    home: "https://supplierlive.proactisp2p.com/Account/Login",
    who: "Some councils in Wales and England",
    free: false,
    steps: [
      "Choose Sign Up and enter your firm's name and main contact.",
      "Write down the Organisation ID and user name it gives you. You need both to sign in.",
      "Follow the link in the email, add the roofing codes below, and tick the buyer for this job.",
    ],
    getFiles: [
      "Sign in and open Opportunities, then this job.",
      "Register your interest, then refresh the page.",
      "Use Request Documents to download every file.",
    ],
    // The steps for getting files are Caerphilly's, from its own notices.
    source:
      "https://caerffili.gov.uk/CaerphillyDocs/Procurement/Supplier_step-by-step_guide.aspx",
  },
  {
    id: "multiquote",
    name: "MultiQuote",
    hosts: ["multiquote.com"],
    home: "https://suppliers.multiquote.com/",
    who: "Colleges, police and some councils",
    free: false,
    steps: [
      "Choose Register. One buyer's guide says it asks for a DUNS number, and won't take Gmail or similar addresses.",
      "Follow the link in the email to set your password.",
      "Under Profile add your company number, and under Categories add roofing.",
    ],
    getFiles: [
      "Sign in and choose Browse to list open jobs.",
      "Open this job and choose Express Interest or Access.",
      "It then appears under Ongoing Tasks, with its files.",
    ],
    source:
      "https://www.newrymournedown.org/media/uploads/multiquote_supplier_registration.pdf",
  },
  {
    id: "atamis",
    name: "Atamis",
    hosts: [
      "health-family.force.com",
      "my.salesforce-sites.com",
      "my.site.com",
      "lightning.force.com",
    ],
    who: "The NHS and some councils",
    free: false,
    steps: [
      "Choose Register on the buyer's welcome page and fill in the form.",
      "Pick your type of work with the magnifying glass. Search for roofing.",
    ],
    getFiles: [
      "Sign in, choose Find Opportunities and open this job.",
      "Choose Register Interest. You can't see the files before that.",
      "Go to My Proposals and Quotes and open the job. The files are under Documentation or Documents.",
    ],
    source:
      "https://www.havering.gov.uk/downloads/file/7172/havering-atamis-supplier-registration-and-portal-guide",
  },
  {
    id: "sell2wales",
    name: "Sell2Wales",
    hosts: ["sell2wales.gov.wales"],
    home: "https://www.sell2wales.gov.wales/",
    who: "Councils and housing associations across Wales",
    free: true,
    steps: [
      "Choose Free Registration, then Sign up now.",
      "Enter your email, type in the six-digit code it sends, and set a password.",
      "Choose Register as a Supplier and fill in all five tabs within 24 hours, or it deletes the sign-up.",
    ],
    getFiles: [
      "Sign in and open this job.",
      "Record your interest, then download the files listed on the notice.",
    ],
    help: "0800 222 9004",
    openPages: true,
    source: "https://www.bridgend.gov.uk/media/0vyplmnl/sell2wales-guide.pdf",
  },
];

/** Where notices are published. The job itself is somewhere else. */
const NOTICE_HOSTS = [
  "find-tender.service.gov.uk",
  "contractsfinder.service.gov.uk",
];

function onHost(host: string, hosts: string[]): boolean {
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

/** Links in a piece of text. Buyers often type instructions around theirs. */
export function linksIn(text: string | null | undefined): URL[] {
  const found = text?.match(/(?:https?:\/\/|\bwww\.)[^\s"'<>]+/gi) ?? [];
  return found.flatMap((raw) => {
    const clean = raw.replace(/[.,;:)\]]+$/, "");
    try {
      return [new URL(/^http/i.test(clean) ? clean : `https://${clean}`)];
    } catch {
      return [];
    }
  });
}

function siteOf(url: URL): BuyerSite | null {
  // Two sites can share the end of an address, and the longer match is right.
  const matches = BUYER_SITES.flatMap((site) =>
    site.hosts
      .filter((h) => onHost(url.hostname, [h]))
      .map((h) => ({ site, length: h.length })),
  );
  return matches.sort((a, b) => b.length - a.length)[0]?.site ?? null;
}

/**
 * True for a link to a site's sign-in or job page. Notices list these as "bidding
 * documents", and reading one as a file gives us the words on a login page.
 */
export function isSitePage(link: string): boolean {
  const [url] = linksIn(link);
  if (!url) return true;
  const site = siteOf(url);
  if (site) return !site.openPages;
  return url.pathname === "/" || /login|sign-?in/i.test(url.pathname);
}

/** How a firm gets this job's documents and sends its bid. Plain data. */
export type BuyerRoute =
  | {
      kind: "site";
      siteId: string;
      name: string;
      link: string;
      signUp: string;
      free: boolean;
      /** Each buyer has its own copy, so one account may not cover the next. */
      perBuyer: boolean;
      steps: string[];
      getFiles: string[];
      help: string | null;
      /** Delta opens a job by code. */
      accessCode: string | null;
      /** What "we have an account" is saved against. */
      accountKey: string;
      note: string | null;
    }
  | { kind: "other"; host: string; link: string; note: string | null }
  | { kind: "email"; email: string; note: string | null };

interface Job {
  submission_url?: string | null;
  source_url?: string | null;
  description?: string | null;
  documents?: NormalizedDocument[] | null;
}

/** The buyer's own words, when the link came with some. */
function noteFrom(text: string | null | undefined): string | null {
  const words = text?.trim() ?? "";
  return words && !/^\S+$/.test(words) ? words : null;
}

function accountKey(site: BuyerSite, url: URL): string {
  if (site.home) return site.home;
  // In-tend and Panacea give each buyer a folder. The others give it a host.
  const folder = /in-tend|panacea/.test(url.hostname)
    ? url.pathname.split("/")[1]
    : "";
  return `https://${url.hostname}/${folder.toLowerCase()}`;
}

function signUpLink(site: BuyerSite, url: URL): string {
  if (onHost(url.hostname, ["kentbusinessportal.org.uk"])) {
    return "https://www.kentbusinessportal.org.uk/delta/signup.html?userType=supplier";
  }
  return site.signUp ?? url.href;
}

export function buyerRoute(job: Job): BuyerRoute | null {
  const note = noteFrom(job.submission_url);
  const stated = [
    ...linksIn(job.submission_url),
    ...(job.documents ?? []).flatMap((d) => linksIn(d.url)),
    ...linksIn(job.source_url),
  ];
  const email = linksIn(job.submission_url).length
    ? undefined
    : job.submission_url?.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0];
  // The description is a last resort: it may mention a site in passing.
  const known =
    stated.find(siteOf) ??
    (email ? undefined : linksIn(job.description).find(siteOf));
  if (known) {
    const site = siteOf(known)!;
    // A notice may give the front page in one place and the job in another.
    const link = [known, ...stated]
      .filter((u) => siteOf(u) === site && !/download/i.test(u.pathname))
      .reduce((a, b) => (b.href.length > a.href.length ? b : a), known);
    return {
      kind: "site",
      siteId: site.id,
      name: site.name,
      link: link.href,
      signUp: signUpLink(site, link),
      free: site.free,
      perBuyer: !site.home,
      steps: site.steps,
      getFiles: site.getFiles,
      help: site.help ?? null,
      accessCode:
        site.id === "delta"
          ? (link.pathname.match(/\/([A-Z0-9]{10})$/)?.[1] ?? null)
          : null,
      accountKey: accountKey(site, link),
      note,
    };
  }

  if (email) return { kind: "email", email, note };

  const other = stated.find((u) => !onHost(u.hostname, NOTICE_HOSTS));
  return other
    ? {
        kind: "other",
        host: other.hostname.replace(/^www\./, ""),
        link: other.href,
        note,
      }
    : null;
}
