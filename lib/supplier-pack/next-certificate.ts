// Which certificate would get a firm past the certificate rules of the most supplier
// lists. It only counts lists whose rules we have read, and leaves out insurance,
// turnover and past jobs, which a certificate doesn't change.

import type { Portal } from "@/lib/portals";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { SSIP_SCHEME } from "@/lib/safety-schemes";
import { matchList } from "./match";
import { EMPTY_PACK } from "./types";

interface Certificate {
  name: string;
  /** What it adds to the firm's details, in words that match.ts reads. */
  adds: string[];
  note: string;
  /** Not worth suggesting until the firm has one of these. */
  after?: RegExp;
  /** Different ways to meet much the same rule. */
  group: string;
}

/** Constructionline from Bronze up includes a safety certificate. */
const SAFETY = new RegExp(
  `${SSIP_SCHEME.source}|\\bconstructionline (bronze|silver|gold|platinum)\\b`,
  "i",
);

/** Cheapest and simplest first, which settles a tie. */
const CERTIFICATES: Certificate[] = [
  {
    name: "a free Constructionline account",
    adds: ["Constructionline Associate"],
    note: "Constructionline calls it Associate membership.",
    group: "constructionline",
  },
  {
    name: "a safety certificate such as CHAS",
    adds: ["CHAS"],
    note: "About £350 to £450 a year for the smallest firms.",
    group: "safety",
  },
  {
    name: "SafeContractor",
    adds: ["SafeContractor"],
    note: "A safety certificate, at a yearly cost. Most lists take CHAS or a similar one instead.",
    group: "safety",
  },
  {
    name: "membership of a roofing trade body",
    adds: ["NFRC"],
    note: "Such as NFRC or the Confederation of Roofing Contractors, at a yearly cost.",
    group: "trade",
  },
  {
    name: "Constructionline Silver",
    adds: ["Constructionline Silver"],
    note: "Its yearly fee goes by your turnover.",
    after: SAFETY,
    group: "constructionline",
  },
  {
    name: "Constructionline Gold",
    adds: ["Constructionline Gold"],
    note: "It checks more than Silver. Its yearly fee goes by your turnover.",
    after: SAFETY,
    group: "constructionline",
  },
  {
    name: "ISO 9001",
    adds: ["ISO 9001"],
    note: "An outside assessor checks how you manage quality. Get a few quotes.",
    group: "iso",
  },
  {
    name: "ISO 14001",
    adds: ["ISO 14001"],
    note: "An outside assessor checks how you manage your effect on the environment. Get a few quotes.",
    group: "iso",
  },
  {
    name: "ISO 9001 and ISO 14001",
    adds: ["ISO 9001", "ISO 14001"],
    note: "Outside assessors check how you manage quality and the environment. Get a few quotes.",
    group: "iso",
  },
];

const IS_CERTIFICATE =
  /^(iso\d+|ssip|safecontractor|constructionline.*|trade-body)$/;

export interface NextCertificate {
  name: string;
  note: string;
  /** The lists whose certificate rules the firm would then meet. */
  opens: string[];
}

export interface CertificateAdvice {
  /** Most lists first. Empty when none would help. */
  next: NextCertificate[];
  /** How many of the lists have rules we have read. */
  known: number;
}

const MOST = 3;

export function nextCertificates(
  lists: Portal[],
  profile: OrganisationProfileRow | null,
): CertificateAdvice {
  const held = [
    ...(profile?.accreditations ?? []),
    ...(profile?.certifications ?? []),
    ...(profile?.memberships ?? []),
  ];
  // "check" counts as met: nobody should buy a certificate they may already have.
  const met = (list: Portal, extra: string[]) =>
    matchList(list, {
      profile: {
        ...profile,
        accreditations: [...held, ...extra],
      } as OrganisationProfileRow,
      pack: EMPTY_PACK,
    }).asks.every((a) => !IS_CERTIFICATE.test(a.id) || a.status !== "missing");

  const known = lists.filter((l) => l.asks.length > 0);
  const blocked = known.filter((l) => !met(l, []));

  const ranked = CERTIFICATES.filter(
    (c) => !c.after || held.some((h) => c.after!.test(h)),
  )
    .map((c) => ({
      ...c,
      opens: blocked.filter((l) => met(l, c.adds)).map((l) => l.name),
    }))
    .filter((c) => c.opens.length > 0)
    // Sorting keeps the order of equals, so the cheaper one stays ahead.
    .sort((a, b) => b.opens.length - a.opens.length);

  const next = ranked.filter(
    (c, i) =>
      !ranked
        .slice(0, i)
        .some(
          (better) =>
            better.group === c.group &&
            c.opens.every((name) => better.opens.includes(name)),
        ),
  );
  return {
    next: next
      .slice(0, MOST)
      .map(({ name, note, opens }) => ({ name, note, opens })),
    known: known.length,
  };
}
