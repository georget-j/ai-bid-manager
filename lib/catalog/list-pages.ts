// Looks at buyers' own pages about their supplier lists once a week, for lists
// that official notices don't tell us about. It never edits what we say about a
// list: it notes that the page changed, the site warns people to check, and the
// sources page asks for someone to read it again.

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeFetch } from "@/lib/safe-fetch";
import { FEED_USER_AGENT } from "./feed";
import { mentionsRoofing } from "./list-words";

const DAY_MS = 86_400_000;
const CHECK_EVERY_MS = 7 * DAY_MS;
/** A change is looked at again this soon, to be sure it is real. */
const CONFIRM_AFTER_MS = 20 * 60 * 60_000;
const PAGES_PER_RUN = 3;
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5_000_000;
const GONE = "gone";

// Sites used by many buyers. They need a sign-in, refuse automated reading, or
// say nothing about the one list.
const SHARED_SITES = [
  "find-tender.service.gov.uk",
  "publiccontractsscotland.gov.uk",
  "sell2wales.gov.wales",
  "etendersni.gov.uk",
  "delta-esourcing.com",
  "due-north.com",
  "in-tendhost.co.uk",
  "panacea-software.com",
  "bravosolution.co.uk",
  "eu-supply.com",
  "supplyingthesouthwest.org.uk",
  "my.site.com",
  "theconstructionindex.co.uk",
  "govmarket.uk",
];

export interface PageRow {
  name: string;
  url: string;
  source_url: string | null;
  page_hash: string | null;
  page_next_hash: string | null;
  page_checked_at: string | null;
}

const CONTRACTS_FINDER =
  /^https:\/\/www\.contractsfinder\.service\.gov\.uk\/notice\/([0-9a-f-]{36})/i;

/** The page to look at for a list: where we read about it, or its own page. */
export function pageToCheck(
  row: Pick<PageRow, "url" | "source_url">,
): string | null {
  return (
    [row.source_url, row.url].find((url) => {
      if (!url) return false;
      const host = new URL(url).hostname;
      return !SHARED_SITES.some((s) => host === s || host.endsWith(`.${s}`));
    }) ?? null
  );
}

export function isDue(row: PageRow, now: Date): boolean {
  if (!row.page_checked_at) return true;
  const age = now.getTime() - Date.parse(row.page_checked_at);
  return age >= (row.page_next_hash ? CONFIRM_AFTER_MS : CHECK_EVERY_MS);
}

/**
 * What a page says about joining, without the menus, news and cookie notices
 * that change all the time.
 */
export function meaningfulText(html: string): string {
  const text = html
    .replace(/<(script|style|noscript|svg|nav|footer)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<\/?(?:p|div|li|h\d|tr|td|br|section|article|ul|dd|dt)\b[^>]*>/gi,
      "\n",
    )
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&");
  const lines = text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim().toLowerCase())
    .filter(
      (l) =>
        l.length > 20 &&
        !l.includes("cookie") &&
        (mentionsRoofing(l) ||
          /\b(?:appl(?:y|ying|ications?)|register|clos(?:es?|ed|ing)|deadline|dynamic|approved|contractors?|suppliers?|until|accredit\w+|insurance|fees?)\b/.test(
            l,
          )),
    );
  return [...new Set(lines)].join("\n");
}

const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");

const get = (url: string) =>
  safeFetch(url, {
    headers: { "User-Agent": FEED_USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

/** Whether the site's robots.txt lets any robot read this page. */
export function robotsAllow(robots: string, path: string): boolean {
  let applies = false;
  let inRules = false;
  let best = { length: -1, allow: true };
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const [field, value] = [m[1].toLowerCase(), m[2].trim()];
    if (field === "user-agent") {
      // Several names in a row share the rules below them.
      if (inRules) applies = false;
      inRules = false;
      applies ||= value === "*";
      continue;
    }
    inRules = true;
    if (!applies || !value) continue;
    const pattern = new RegExp(
      "^" +
        value
          .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
          .replace(/\*/g, ".*")
          .replace(/\\\$$/, "$"),
    );
    const allow = field === "allow";
    if (
      pattern.test(path) &&
      (value.length > best.length || (value.length === best.length && allow))
    ) {
      best = { length: value.length, allow };
    }
  }
  return best.allow;
}

/** A fingerprint of the page, or null when the site wouldn't let us read it. */
async function readPage(page: string): Promise<string | null> {
  const notice = CONTRACTS_FINDER.exec(page);
  if (notice) {
    // Its web pages refuse robots, but it has an official API.
    const res = await get(
      `https://www.contractsfinder.service.gov.uk/api/rest/2/get_published_notice/json/${notice[1]}`,
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { notice?: Record<string, unknown> };
    const { status, deadlineDate, end } = body.notice ?? {};
    return status ? hash(JSON.stringify([status, deadlineDate, end])) : null;
  }

  const url = new URL(page);
  const robots = await get(`${url.origin}/robots.txt`);
  if (robots.status >= 500 || robots.status === 429) return null;
  if (
    robots.ok &&
    !robotsAllow(await robots.text(), url.pathname + url.search)
  ) {
    return null;
  }

  const res = await get(page);
  if (res.status === 404 || res.status === 410) return GONE;
  if (!res.ok) return null;
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_BYTES) return null;
  if (!res.headers.get("content-type")?.includes("html")) return hash(body);
  const text = meaningfulText(body.toString("utf8"));
  // An empty shell filled in by scripts tells us nothing.
  return text ? hash(text) : null;
}

/** What to save after a look at the page. */
export function pageResult(
  row: PageRow,
  seen: string | null,
  now: Date,
): Record<string, unknown> {
  const today = now.toISOString().slice(0, 10);
  const looked = { page_checked_at: now.toISOString() };
  if (seen === null) return looked;
  const read = { ...looked, page_read_on: today };
  if (row.page_hash === null && seen !== GONE) {
    return { ...read, page_hash: seen, page_next_hash: null };
  }
  if (seen === row.page_hash) return { ...read, page_next_hash: null };
  // Some pages differ on every visit, so a change counts once it is seen twice.
  if (seen !== row.page_next_hash) return { ...read, page_next_hash: seen };
  return {
    ...read,
    page_hash: seen,
    page_next_hash: null,
    page_changed_on: today,
  };
}

/** Look at the few pages that are most overdue. Returns how many. */
export async function checkListPages(
  supabase: SupabaseClient,
  now = new Date(),
): Promise<number> {
  const { data, error } = await supabase
    .from("manual_sources")
    .select("name, url, source_url, page_hash, page_next_hash, page_checked_at")
    .eq("kind", "supplier-list")
    .order("page_checked_at", { ascending: true, nullsFirst: true });
  if (error) throw new Error(`supplier list pages: ${error.message}`);

  const due = ((data ?? []) as PageRow[])
    .filter((row) => pageToCheck(row) && isDue(row, now))
    .slice(0, PAGES_PER_RUN);
  await Promise.all(
    due.map(async (row) => {
      const seen = await readPage(pageToCheck(row)!).catch(() => null);
      const { error: failed } = await supabase
        .from("manual_sources")
        .update(pageResult(row, seen, now))
        .eq("name", row.name);
      if (failed) {
        console.error(`[supplier-lists] ${row.name}: ${failed.message}`);
      }
    }),
  );
  return due.length;
}
