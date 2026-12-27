// How much AI each firm, guest and the whole site may use. Every call to OpenAI passes
// through here on its way out (see aiFetch in lib/ai-status.ts), so a new AI feature is
// covered without doing anything.

import { headers } from "next/headers";
import { USED_UP } from "./ai-stopped";
import { isGuest } from "./guest";
import { getOrgIdForUser } from "./org";
import { getAuthUser } from "./supabase-server";
import { getServiceSupabase } from "./supabase-service";

const dollars = (n: number) => Math.round(n * 1_000_000);

/**
 * In US dollars, as OpenAI charges. By our estimate, a big tender with 80 things to
 * answer costs about $0.25 from start to finish, and most cost under $0.10. So a firm can do about six
 * big ones in a day and 24 in a month, and still leave most of its £20.
 */
export const LIMITS = {
  firm: { day: dollars(1.5), month: dollars(6) },
  /** Someone looking round without an account. Enough for a big tender. */
  guest: { day: dollars(0.4), month: dollars(1) },
  /** All of them together, because anyone can start again as a new guest. */
  guests: { day: dollars(3), month: dollars(30) },
  /** Everything, including our own overnight work. The most a month can cost. */
  site: { day: dollars(10), month: dollars(100) },
} as const;

/** Our own overnight work is only held back by the site's limit. */
const NO_LIMIT = { day: dollars(1_000_000), month: dollars(1_000_000) };

export type Asker =
  { kind: "firm" | "guest"; id: string } | { kind: "visitor" | "system" };

/** The totals a call counts towards. The site is last, so it's locked for least time. */
export function countsTowards(
  asker: Asker,
): Array<{ who: string; day: number; month: number }> {
  const site = { who: "site", ...LIMITS.site };
  const guests = { who: "guests", ...LIMITS.guests };
  switch (asker.kind) {
    case "firm":
      return [{ who: `org:${asker.id}`, ...LIMITS.firm }, site];
    case "guest":
      return [{ who: `org:${asker.id}`, ...LIMITS.guest }, guests, site];
    case "visitor":
      return [guests, site];
    case "system":
      return [{ who: "system", ...NO_LIMIT }, site];
  }
}

function usedUpText(asker: Asker, limit: string): string {
  if (limit.startsWith("site:")) return USED_UP.site;
  if (limit.startsWith("guests:")) return USED_UP.guests;
  if (asker.kind === "guest") return USED_UP.guest;
  return limit.endsWith(":month") ? USED_UP.firmMonth : USED_UP.firmDay;
}

// ── What a call costs ────────────────────────────────────────────────────────

/** Dollars for a million tokens, which is also millionths of a dollar for one. */
const PRICES: Array<[model: RegExp, input: number, output: number]> = [
  [/^gpt-6-luna/, 0.1, 0.5],
  [/^text-embedding-3-small/, 0.02, 0],
];
/** For a model that isn't listed. High, so a dearer one can't slip under a limit. */
const UNKNOWN_PRICE = [5, 25] as const;
const CACHED = 0.1;
const CACHE_WRITE = 1.25;
const WEB_SEARCH = dollars(0.01);

export interface Usage {
  input: number;
  cached: number;
  cacheWrite: number;
  output: number;
  searches: number;
}

const priceOf = (model: unknown) => {
  const known = PRICES.find(([name]) => name.test(String(model)));
  return known ? ([known[1], known[2]] as const) : UNKNOWN_PRICE;
};

export function costMicros(model: unknown, u: Usage): number {
  const [input, output] = priceOf(model);
  const plain = Math.max(0, u.input - u.cached - u.cacheWrite);
  return Math.ceil(
    input * (plain + u.cached * CACHED + u.cacheWrite * CACHE_WRITE) +
      output * u.output +
      WEB_SEARCH * u.searches,
  );
}

type Json = Record<string, unknown>;

/** What OpenAI says a call used. Null if it doesn't say. */
export function readUsage(reply: unknown): Usage | null {
  const usage = (reply as Json | null)?.usage as Json | null | undefined;
  if (!usage) return null;
  const details = (usage.prompt_tokens_details ??
    usage.input_tokens_details ??
    {}) as Json;
  const output = (reply as Json).output;
  return {
    input: Number(usage.prompt_tokens ?? usage.input_tokens ?? 0),
    cached: Number(details.cached_tokens ?? 0),
    cacheWrite: Number(details.cache_write_tokens ?? 0),
    output: Number(usage.completion_tokens ?? usage.output_tokens ?? 0),
    searches: Array.isArray(output)
      ? output.filter((o) => o?.type === "web_search_call").length
      : 0,
  };
}

/** A photo is sent as text, but is charged by its size and not its length. */
const PHOTO = /"data:image\/[^"]*"/g;
const PHOTO_TOKENS = 2_500;
const LIKELY_OUTPUT = 2_000;
const LIKELY_SEARCHES = 2;

/** A guess to set aside before the call. English is about four characters a token. */
export function likelyMicros(body: Json): number {
  let photos = 0;
  const text = JSON.stringify(body).replace(PHOTO, () => (photos++, ""));
  const searches =
    Array.isArray(body.tools) &&
    body.tools.some((t) => String(t?.type).startsWith("web_search"));
  return costMicros(body.model, {
    input: text.length / 4 + photos * PHOTO_TOKENS,
    cached: 0,
    cacheWrite: 0,
    output: LIKELY_OUTPUT,
    searches: searches ? LIKELY_SEARCHES : 0,
  });
}

// ── Who is asking ────────────────────────────────────────────────────────────

const askers = new WeakMap<object, Promise<Asker>>();

async function findAsker(request: Headers): Promise<Asker> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.get("authorization") === `Bearer ${secret}`) {
    return { kind: "system" };
  }
  const user = await getAuthUser();
  if (!user) return { kind: "visitor" };
  return {
    kind: isGuest(user) ? "guest" : "firm",
    id: (await getOrgIdForUser(user.id)) ?? user.id,
  };
}

/** Looked up once for each request, however many calls it makes. */
async function whoIsAsking(): Promise<Asker> {
  let request: Headers;
  try {
    request = await headers();
  } catch {
    // A script, not someone on the site.
    return { kind: "system" };
  }
  let asker = askers.get(request);
  if (!asker) {
    asker = findAsker(request);
    askers.set(request, asker);
    asker.catch(() => askers.delete(request));
  }
  return asker;
}

// ── Setting aside and settling up ────────────────────────────────────────────

export interface Allowance {
  /** What to tell the person, if a limit has been reached. */
  refused: string | null;
  /** Records what the call really used. Null gives back what was set aside. */
  settle: (usage: Usage | null) => Promise<void>;
}

/**
 * Asks whether a call may go ahead. If our own count can't be read, it may: the
 * spending limit on OpenAI's side still holds.
 */
export async function takeAllowance(body: Json): Promise<Allowance> {
  try {
    const asker = await whoIsAsking();
    const counts = countsTowards(asker);
    const who = counts.map((c) => c.who);
    const aside = likelyMicros(body);
    const { data: limit, error } = await getServiceSupabase().rpc(
      "take_ai_allowance",
      {
        p_who: who,
        p_day_limits: counts.map((c) => c.day),
        p_month_limits: counts.map((c) => c.month),
        p_micros: aside,
      },
    );
    if (error) throw new Error(error.message);
    if (limit) console.error(`[ai] limit reached: ${limit}`);
    return {
      refused: limit ? usedUpText(asker, limit) : null,
      settle: async (usage) => {
        const { error: unsettled } = await getServiceSupabase().rpc(
          "settle_ai_usage",
          {
            p_who: who,
            p_micros_change:
              (usage ? costMicros(body.model, usage) : 0) - aside,
            p_calls: usage ? 1 : 0,
            p_input_tokens: usage?.input ?? 0,
            p_cached_tokens: usage?.cached ?? 0,
            p_cache_write_tokens: usage?.cacheWrite ?? 0,
            p_output_tokens: usage?.output ?? 0,
          },
        );
        if (unsettled) {
          console.error("[ai] could not record a cost:", unsettled.message);
        }
      },
    };
  } catch (err) {
    console.error("[ai] could not check the limits:", err);
    return { refused: null, settle: async () => {} };
  }
}

// ── For operators ────────────────────────────────────────────────────────────

export interface UsageRow {
  who: string;
  micros: number;
  micros_today: number;
  calls: number;
  input_tokens: number;
  cached_tokens: number;
}

/** This month's totals, then the firms that cost most. */
export async function getUsageThisMonth(): Promise<UsageRow[]> {
  const { data, error } = await getServiceSupabase().rpc("ai_usage_this_month");
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** A limit that is stopping everyone, or every guest. */
export function sharedLimitReached(
  rows: UsageRow[],
): { who: "site" | "guests"; until: "tomorrow" | "the 1st" } | null {
  // A call is refused if it would go over, so the total stops just short.
  const near = 0.99;
  for (const who of ["site", "guests"] as const) {
    const row = rows.find((r) => r.who === who);
    if (!row) continue;
    if (row.micros >= LIMITS[who].month * near)
      return { who, until: "the 1st" };
    if (row.micros_today >= LIMITS[who].day * near) {
      return { who, until: "tomorrow" };
    }
  }
  return null;
}
