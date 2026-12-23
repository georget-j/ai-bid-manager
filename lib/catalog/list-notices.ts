// Spots supplier lists in the official notices we already collect: new ones a
// roofer could join, and changes to ones we show. Runs on every new notice, so
// nobody has to search for lists by hand.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { NormalizedOpportunity } from "@/lib/procurement/types";
import { isWholeCountry, placeLabel, ukPlace } from "@/lib/procurement/places";
import { mentionsRoofing } from "./list-words";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

/** Contracts Finder is left out: its lists are nearly all copies of these. */
const SOURCES = new Set(["find-tender", "public-contracts-scotland"]);

/** Lists for large utility contractors, checked by hand and left out. */
const NOT_FOR_ROOFERS = new Set([
  "ocds-h6vhtk-04e7a8", // Achilles UVDB
  "ocds-h6vhtk-06c0c7", // Cadent Gas property
  "ocds-h6vhtk-07b35d", // National Grid property
]);

/** Lists under the 2015 rules must end by this day. Scotland has its own rules. */
const OLD_RULES_END = "2029-02-23";

const DAY_MS = 86_400_000;
const LIST_TITLE =
  /dynamic (?:purchasing|market)|\bdps\b|(?:approved|standing|select) list|list of approved/i;
/** Construction, or repair and maintenance of buildings. */
const BUILDING_CODE = /^(?:45|50000|507)/;
const ROOF_CODE = /^4526[19]/;

export interface ListNotice {
  /** What we recognise this list by in later notices. */
  keys: string[];
  ocid: string;
  published: string;
  noticeUrl: string;
  /**
   * new: taking firms. announced: not open yet, or not certain. changed: news
   * about a list. ended: the buyer closed it.
   */
  event: "new" | "announced" | "changed" | "ended";
  /** Null when the notice gives none, or says it is open-ended. */
  closesOn: string | null;
  /** The first deadline of a list that stays open after it. */
  firstRound: string | null;
  /** A dynamic market under the Procurement Act, which says when it ends. */
  market: boolean;
  /** Building work that a roofer might do. */
  suits: boolean;
  namesRoofing: boolean;
  title: string;
  buyer: string | null;
  region: string | null;
  source: string;
}

const day = (iso: unknown): string | null => {
  // Open-ended lists give a period of 1e9999 days, or a year such as 9999.
  const time = typeof iso === "string" ? Date.parse(iso) : NaN;
  if (Number.isNaN(time)) return null;
  const text = new Date(time).toISOString().slice(0, 10);
  return text < "2060" ? text : null;
};

/** The Procurement Act notice type, such as UK14, of this release itself. */
function noticeType(release: AnyRecord): string | null {
  const docs = [
    release.tender ?? {},
    ...(release.awards ?? []),
    ...(release.contracts ?? []),
  ].flatMap((x: AnyRecord) => (x.documents ?? []) as AnyRecord[]);
  const typed = docs.filter((d) => typeof d.noticeType === "string");
  const own = typed.find((d) => d.id === release.id) ?? typed.at(-1);
  return own?.noticeType ?? null;
}

/** Null when the notice has nothing to do with a list. */
export function readListNotice(
  raw: unknown,
  opp: NormalizedOpportunity,
  isKnown: (ocid: string) => boolean = () => false,
): ListNotice | null {
  const release = raw as AnyRecord;
  const ocid = opp.canonicalOcid;
  const published = day(opp.publishedAt);
  if (!ocid || !published || !SOURCES.has(opp.sourceName)) return null;
  if (NOT_FOR_ROOFERS.has(ocid)) return null;

  const tender: AnyRecord = release.tender ?? {};
  const techniques: AnyRecord = tender.techniques ?? {};
  const type = noticeType(release);
  const tags = ((release.tag ?? []) as string[]).join(" ").toLowerCase();
  const known = isKnown(ocid);

  const deadline = day(opp.deadlineAt);
  const daysToApply = deadline
    ? (Date.parse(deadline) - Date.parse(published)) / DAY_MS
    : 0;
  const longDeadline = daysToApply > 180;
  const market = ["UK13", "UK14", "UK15", "UK16"].includes(type ?? "");

  let event: ListNotice["event"];
  if (
    type === "UK16" ||
    (techniques.dynamicPurchasingSystem?.status === "terminated" &&
      (market || known)) ||
    (known && /cancellation|termination|withdraw/.test(tags))
  ) {
    event = "ended";
  } else if (type === "UK13") event = "announced";
  else if (type === "UK14") event = "new";
  else if (type === "UK15") event = "changed";
  // Any other new-style notice is a job or a framework, even one bought through a
  // dynamic market.
  else if (type) return null;
  else if (/\btender\b/.test(tags)) {
    const flagged = techniques.hasDynamicPurchasingSystem === true;
    // Many buyers don't tick the box, so go by the title. Jobs given out through a
    // list can name it too, but they don't take applications for months or run
    // for years.
    const years = ((tender.lots ?? []) as AnyRecord[]).some(
      (l) => Number(l.contractPeriod?.durationInDays) >= 700,
    );
    const titled = LIST_TITLE.test(opp.title) && (longDeadline || years);
    if (!flagged && !titled) return null;
    event = "new";
  } else if (known && /update|amendment/.test(tags)) event = "changed";
  else return null;

  const lotWords = (opp.lots ?? [])
    .map((l) => `${l.title ?? ""} ${l.description ?? ""}`)
    .join(" ");
  const namesRoofing = mentionsRoofing(
    `${opp.title} ${opp.description ?? ""} ${lotWords}`,
  );
  const building =
    tender.mainProcurementCategory === "works" ||
    opp.cpvCodes.some((c) => BUILDING_CODE.test(c));

  const period: AnyRecord = techniques.frameworkAgreement?.period ?? {};
  let closesOn = market
    ? (day(period.endDate) ?? deadline)
    : longDeadline
      ? deadline
      : null;
  const region = listRegion(tender, opp);
  const scottish = placeLabel({ region })?.endsWith("Scotland");
  if (
    !market &&
    closesOn &&
    closesOn > OLD_RULES_END &&
    opp.sourceName === "find-tender" &&
    !scottish
  ) {
    closesOn = OLD_RULES_END;
  }

  return {
    keys: [ocid, titleKey(opp.title, opp.buyerName ?? null)],
    ocid,
    published,
    noticeUrl:
      opp.sourceName === "find-tender"
        ? `https://www.find-tender.service.gov.uk/Notice/${opp.sourceNoticeId}`
        : (opp.sourceUrl ?? ""),
    event,
    closesOn,
    market,
    firstRound: !market && !longDeadline ? deadline : null,
    suits:
      building && (namesRoofing || opp.cpvCodes.some((c) => ROOF_CODE.test(c))),
    namesRoofing,
    title: opp.title,
    buyer: opp.buyerName ?? null,
    region,
    source: opp.sourceName,
  };
}

/**
 * Where the work is. For a tender that says "UK" we go by the buyer's office, but
 * many lists really are for the whole country.
 */
function listRegion(
  tender: AnyRecord,
  opp: NormalizedOpportunity,
): string | null {
  const given = ((tender.items ?? []) as AnyRecord[])
    .flatMap((i) => (i.deliveryAddresses ?? []) as AnyRecord[])
    .map((a) => ukPlace(a.region));
  return (
    given.find((p) => p !== null && isWholeCountry(p)) ??
    opp.region ??
    opp.buyerRegion ??
    null
  );
}

/** The same list on two sites has the same title and buyer but another ocid. */
export function titleKey(title: string, buyer: string | null): string {
  const plain = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${plain(title)}|${plain(buyer ?? "")}`;
}

/** "DYNAMIC PURCHASING SYSTEM" as "Dynamic purchasing system". */
const calm = (text: string) =>
  text === text.toUpperCase()
    ? text.charAt(0) + text.slice(1).toLowerCase()
    : text;

/** "SEVERN TRENT WATER UK LTD" as "Severn Trent Water UK Ltd". */
const calmName = (name: string) =>
  name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(/\b(?!(?:of|and|the|for)\b)[a-z]/g, (c) => c.toUpperCase())
        .replace(/\b(?:Uk|Nhs|Ni)\b/g, (w) => w.toUpperCase())
    : name;

const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** The row for a list nobody has read. It says only what the notice says. */
export function newListRow(n: ListNotice) {
  const buyer = n.buyer ? calmName(n.buyer.trim()) : null;
  const title = calm(n.title.trim());
  const named = buyer && !title.toLowerCase().includes(buyer.toLowerCase());
  return {
    name: named ? `${title} (${buyer})` : title,
    kind: "supplier-list",
    // The buyer's own link is often a sign-in page shared by many lists, so send
    // people to the notice, which explains how to apply.
    url: n.noticeUrl,
    area:
      placeLabel({ region: n.region, source_name: n.source }) ??
      "Area not stated",
    places: n.region,
    what:
      `${buyer ? `Set up by ${buyer}. ` : ""}` +
      (n.namesRoofing
        ? "Its notice names roofing."
        : "Its notice covers roof work by code only, so ask which trades it takes."),
    how: "Open the notice and follow its instructions to apply.",
    needs: openingNote(n),
    closes_on: n.closesOn,
    source_url: n.noticeUrl,
    checked_on: n.published,
    position: 200,
    found_automatically: true,
    notice_keys: n.keys,
  };
}

function openingNote(n: ListNotice): string | null {
  if (n.event === "announced") {
    return `The buyer announced it on ${longDay(n.published)}. Check the notice to see if it has opened.`;
  }
  return n.firstRound
    ? `Its first round of applications ends on ${longDay(n.firstRound)}. Lists like this normally take firms after that too, but check.`
    : null;
}

export interface KnownList {
  name: string;
  checked_on: string;
  closes_on: string | null;
  is_open: boolean;
  found_automatically: boolean;
  notice_keys: string[];
}

/** What to change on a list we show. Null for nothing. */
export function listUpdate(
  list: KnownList,
  n: ListNotice,
): Record<string, unknown> | null {
  // What we hold is newer than this notice.
  if (n.published < list.checked_on) return null;
  // One entry can stand for several notices, such as one for each country.
  const ocids = list.notice_keys.filter((k) => k.startsWith("ocds-"));
  const whole = ocids.length <= 1;

  if (n.event === "ended") {
    if (!whole) return { page_changed_on: n.published };
    return {
      is_open: false,
      opens_next: `The buyer ended this list on ${longDay(n.published)}.`,
      source_url: n.noticeUrl,
      ...(list.found_automatically && { checked_on: n.published }),
    };
  }

  const closes =
    whole && n.closesOn && n.closesOn !== list.closes_on
      ? { closes_on: n.closesOn }
      : null;
  if (list.found_automatically) {
    return {
      ...closes,
      checked_on: n.published,
      source_url: n.noticeUrl,
      ...(n.event !== "announced" && { needs: openingNote(n) }),
      is_open: true,
      opens_next: null,
    };
  }
  // Old-style change notices don't say in a readable way what changed, and a
  // closed list with a new notice may have opened again.
  const unclear =
    (n.event === "changed" && !n.market) ||
    (n.event === "new" && !list.is_open);
  return closes ?? (unclear ? { page_changed_on: n.published } : null);
}

/**
 * Add new lists and update known ones from a page of new notices. Returns what
 * went wrong, which never holds up the tenders.
 */
export async function recordListNotices(
  supabase: SupabaseClient,
  notices: Array<{ raw: unknown; opp: NormalizedOpportunity }>,
): Promise<string[]> {
  const wanted = notices.filter((n) => SOURCES.has(n.opp.sourceName));
  if (wanted.length === 0) return [];

  const { data, error } = await supabase
    .from("manual_sources")
    .select(
      "name, checked_on, closes_on, is_open, found_automatically, notice_keys",
    )
    .eq("kind", "supplier-list");
  if (error) return [`supplier lists: ${error.message}`];
  const byKey = new Map<string, KnownList>();
  for (const list of (data ?? []) as KnownList[]) {
    for (const key of list.notice_keys ?? []) byKey.set(key, list);
  }

  const found = wanted
    .map(({ raw, opp }) => readListNotice(raw, opp, (o) => byKey.has(o)))
    .filter((n) => n !== null)
    .sort((a, b) => a.published.localeCompare(b.published));

  const errors: string[] = [];
  for (const n of found) {
    const list = byKey.get(n.keys[0]) ?? byKey.get(n.keys[1]);
    if (list) {
      const change = listUpdate(list, n);
      if (!change) continue;
      const { error: failed } = await supabase
        .from("manual_sources")
        .update(change)
        .eq("name", list.name);
      if (failed) errors.push(`supplier list ${list.name}: ${failed.message}`);
      else Object.assign(list, change);
      continue;
    }
    // A change to a list we don't show means it was left out, or never fitted.
    const fresh = n.event === "new" || n.event === "announced";
    if (!fresh || !n.suits || !n.noticeUrl.startsWith("https://")) continue;
    if (n.closesOn && n.closesOn < new Date().toISOString().slice(0, 10)) {
      continue;
    }
    const row = newListRow(n);
    const { error: failed } = await supabase.from("manual_sources").insert(row);
    if (failed) {
      errors.push(`supplier list ${row.name}: ${failed.message}`);
      continue;
    }
    console.log(`[supplier-lists] added ${row.name}`);
    const added: KnownList = { ...row, is_open: true };
    for (const key of n.keys) byKey.set(key, added);
  }
  return errors;
}
