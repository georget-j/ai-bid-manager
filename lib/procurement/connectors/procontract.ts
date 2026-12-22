import { parse, type HTMLElement } from "node-html-parser";
import type {
  FetchSinceParams,
  NormalizedOpportunity,
  ProcurementSourceConnector,
  SourceFetchResult,
} from "../types";
import { proactisGet } from "./proactis";

// ProContract (procontract.due-north.com) has no API. This reads its public list
// of open opportunities and each notice's public page, the same pages anyone sees
// without an account. Its robots.txt allows this. Requests go one at a time with a
// pause between them, and contact names and emails are never stored.
const BASE_URL = "https://procontract.due-north.com";
const USER_AGENT =
  process.env.PROCUREMENT_USER_AGENT ??
  "Mozilla/5.0 (compatible; AIBidManager/1.0; +https://ai-bid-manager.vercel.app)";
const REQUEST_TIMEOUT_MS = 30_000;
const PAUSE_MS = Number(process.env.PROCONTRACT_PAUSE_MS ?? "400");
const DAY_MS = 24 * 60 * 60 * 1000;

/** One row of the public list. Dates are ISO days. */
export interface ProContractListing {
  id: string;
  reference: string;
  title: string;
  buyer: string;
  opens: string;
  closes: string | null;
  value: number | null;
}

/** What a notice's own page adds. */
export interface ProContractDetail {
  cpvCodes: string[];
  description: string | null;
  regions: string[];
  /** ISO instant, more exact than the list's closing day. */
  closesAt: string | null;
  contractStart: string | null;
  contractEnd: string | null;
}

export type ProContractRaw = ProContractListing & Partial<ProContractDetail>;

const text = (el: HTMLElement | null | undefined): string =>
  (el?.text ?? "").replace(/\s+/g, " ").trim();

/** "23/12/2026" → "2026-12-23" */
function isoDay(value: string): string | null {
  const m = value.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** A UK wall-clock day and time as an ISO instant, allowing for summer time. */
export function londonInstant(day: string, time: string): string {
  const asUtc = new Date(`${day}T${time}:00Z`);
  const shown = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(asUtc);
  const ahead = (Number(shown) - asUtc.getUTCHours() + 24) % 24;
  return new Date(asUtc.getTime() - ahead * 60 * 60 * 1000).toISOString();
}

export function parseListing(html: string): ProContractListing[] {
  const rows = parse(html).querySelectorAll("tr.gridrow, tr.gridrow_alternate");
  return rows.flatMap((row) => {
    const cells = row.querySelectorAll("td");
    const link = row.querySelector("a[href*=advertId]");
    const id = link?.getAttribute("href")?.match(/advertId=([\w-]+)/)?.[1];
    const opens = isoDay(text(cells[2]));
    if (!link || !id || !opens) return [];
    const amount = Number(text(cells[4]).replace(/[£,]/g, ""));
    return [
      {
        id,
        reference: link.getAttribute("title") ?? "",
        title: text(link),
        buyer: text(cells[1]),
        opens,
        closes: isoDay(text(cells[3])),
        value: amount > 0 ? amount : null,
      },
    ];
  });
}

/** Whether the list has a page after this one. */
export function hasPageAfter(html: string, page: number): boolean {
  return new RegExp(`[?&;]Page=${page + 1}\\b`).test(html);
}

export function parseDetail(html: string): ProContractDetail {
  const root = parse(html);
  // Label and value cells alternate, sometimes twice in one row.
  const cellsAfter = new Map<string, HTMLElement>();
  for (const row of root.querySelectorAll(".row")) {
    const cells = row.childNodes.filter(
      (n): n is HTMLElement => "tagName" in n && Boolean(n.tagName),
    );
    for (let i = 0; i + 1 < cells.length; i += 2) {
      const label = text(cells[i]);
      if (!cellsAfter.has(label)) cellsAfter.set(label, cells[i + 1]);
    }
  }
  const lines = (label: string) =>
    (cellsAfter.get(label)?.querySelectorAll("div") ?? [])
      .filter((d) => !d.querySelector("a"))
      .map(text)
      .filter(Boolean);

  const description = cellsAfter
    .get("Description")
    ?.querySelector(".show-more__content");
  const closing = text(
    root.querySelector("#expression-of-interest-window"),
  ).match(/to (\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2})/);

  return {
    // Some buyers use other category schemes, so keep only real CPV codes.
    cpvCodes: lines("Categories").flatMap(
      (l) => l.match(/^(\d{8})-\d\b/)?.[1] ?? [],
    ),
    description: description
      ? parse(description.innerHTML.replace(/<br\s*\/?>/gi, "\n"))
          .text.replace(/[^\S\n]+/g, " ")
          .replace(/\s*\n\s*/g, "\n")
          .trim() || null
      : null,
    regions: lines("Region(s) of supply"),
    closesAt: closing ? londonInstant(isoDay(closing[1])!, closing[2]) : null,
    contractStart: isoDay(text(cellsAfter.get("Start date"))),
    contractEnd: isoDay(text(cellsAfter.get("End date"))),
  };
}

// The list is newest first and shifts down as notices are added, so a sync that
// takes several runs would miss what was published meanwhile. The cursor carries
// the window it started with and the day it began, and once the walk is finished it
// goes back to page 1 for anything newer than that.
interface Cursor {
  page: number;
  from: string;
  began: string;
}

function readCursor(value: string | null | undefined): Cursor | null {
  const m = value?.match(/^(\d+)\|(\d{4}-\d{2}-\d{2})\|(\d{4}-\d{2}-\d{2})$/);
  return m ? { page: Number(m[1]), from: m[2], began: m[3] } : null;
}

const writeCursor = (c: Cursor) => `${c.page}|${c.from}|${c.began}`;

const pause = () => new Promise((r) => setTimeout(r, PAUSE_MS));

function getPage(path: string): Promise<string> {
  return proactisGet(
    `${BASE_URL}${path}`,
    { Accept: "text/html", "User-Agent": USER_AGENT },
    REQUEST_TIMEOUT_MS,
  );
}

const advertPath = (id: string) => `/Advert?advertId=${encodeURIComponent(id)}`;

/** Buyers test the system in public. "***DO NOT USE***" isn't a tender. */
const isJunk = (l: ProContractListing) => /do not use/i.test(l.title);

export const proContractConnector: ProcurementSourceConnector = {
  sourceName: "procontract",
  displayName: "ProContract",
  baseUrl: BASE_URL,
  overlapsNational: true,

  // One page is ten notices. The site ignores requests for more.
  async fetchSince({
    from,
    to,
    cursor,
  }: FetchSinceParams): Promise<SourceFetchResult> {
    const today = new Date().toISOString().slice(0, 10);
    const at = readCursor(cursor) ?? {
      page: 1,
      from: from.toISOString().slice(0, 10),
      began: today,
    };
    const lastDay = to.toISOString().slice(0, 10);

    const html = await getPage(
      `/Opportunities/Index?Page=${at.page}&PageSize=10&SortColumn=ExpressionStartDate&SortDirection=Descending`,
    );
    const listings = parseListing(html);
    if (listings.length === 0 && at.page === 1) {
      throw new Error("ProContract's list had no notices: has it changed?");
    }

    const rawItems: ProContractRaw[] = [];
    for (const listing of listings) {
      if (listing.opens < at.from || listing.opens > lastDay) continue;
      if (isJunk(listing)) continue;
      await pause();
      try {
        const detail = parseDetail(await getPage(advertPath(listing.id)));
        rawItems.push({ ...listing, ...detail });
      } catch (err) {
        // Keep what the list says. The full version replaces it if a later sync
        // still covers this day.
        console.error(`[procontract] ${listing.reference}: ${String(err)}`);
        rawItems.push(listing);
      }
    }

    const more =
      listings.length > 0 &&
      listings[listings.length - 1].opens >= at.from &&
      hasPageAfter(html, at.page);
    let next: Cursor | null = null;
    if (more) {
      next = { ...at, page: at.page + 1 };
    } else if (at.began < today) {
      const dayBefore = new Date(Date.parse(at.began) - DAY_MS);
      next = {
        page: 1,
        from: dayBefore.toISOString().slice(0, 10),
        began: today,
      };
    }
    if (next) await pause();

    return {
      sourceName: "procontract",
      rawItems,
      nextCursor: next && writeCursor(next),
      fetchedAt: new Date().toISOString(),
      hasMore: next !== null,
    };
  },

  async normalize(raw: unknown): Promise<NormalizedOpportunity[]> {
    const r = raw as ProContractRaw;
    const url = `${BASE_URL}${advertPath(r.id)}`;
    const early = /market (engagement|testing|consultation|sounding)/i.test(
      `${r.title} ${(r.description ?? "").slice(0, 200)}`,
    );
    return [
      {
        sourceName: "procontract",
        sourceNoticeId: r.id,
        sourceUrl: url,
        submissionUrl: url,
        title: r.title,
        description: r.description ?? null,
        buyerName: r.buyer || null,
        noticeType: null,
        procurementStage: early ? "planning" : "tender",
        status: early ? "planned" : "active",
        cpvCodes: r.cpvCodes ?? [],
        region: r.regions?.length ? r.regions.join(", ") : null,
        valueAmount: r.value,
        valueCurrency: "GBP",
        publishedAt: londonInstant(r.opens, "00:00"),
        deadlineAt:
          r.closesAt ?? (r.closes ? londonInstant(r.closes, "23:59") : null),
        contractStartAt: r.contractStart ?? null,
        contractEndAt: r.contractEnd ?? null,
        frameworkFlag: /framework/i.test(r.title),
        rawJson: raw,
      },
    ];
  },
};
