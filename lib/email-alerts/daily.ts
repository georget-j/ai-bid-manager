import { FOCUS_TENDER_FILTER, type TenderFilter } from "@/lib/focus";
import {
  FIRM_COLUMNS,
  doesHeritage,
  hasRules,
  tenderFilterFor,
  type Firm,
} from "@/lib/firm-jobs";
import { listOpportunities } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";
import { newTendersMessage } from "./messages";
import {
  NEWS_DAYS,
  newTendersFor,
  type AlertTender,
  type OtherNotice,
} from "./new-tenders";
import { emailSettings, sendEmail } from "./send";
import type { EmailAlert } from "./store";

const PAGE = 1000;
/** Resend takes a few emails a second. */
const PAUSE_MS = 500;
/** Stop well before the function is cut off. The rest go out next time. */
const BUDGET_MS = 240_000;
/** Ids go in the address of the request, which can only be so long. */
const IDS_PER_REQUEST = 100;

function fail(what: string, error: { message: string } | null) {
  if (error) throw new Error(`${what}: ${error.message}`);
}

/** Open roofing tenders from the last two weeks, by the site list's own rules. */
async function recentTenders(
  now: Date,
  anyOf: TenderFilter,
): Promise<AlertTender[]> {
  const all: AlertTender[] = [];
  for (;;) {
    const { opportunities } = await listOpportunities({
      status: "active",
      deadline: "open",
      anyOf,
      publishedSince: new Date(now.getTime() - NEWS_DAYS * 86_400_000),
      limit: 200,
      offset: all.length,
    });
    all.push(...opportunities);
    if (opportunities.length < 200) return all;
  }
}

async function otherNotices(ids: string[]): Promise<OtherNotice[]> {
  const found: OtherNotice[] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
    const { data, error } = await getServiceSupabase()
      .from("opportunities")
      .select("id, replaced_by, procurement_stage, published_at, created_at")
      .is("added_by_org_id", null)
      .in("replaced_by", ids.slice(i, i + IDS_PER_REQUEST));
    fail("other notices", error);
    found.push(...((data ?? []) as OtherNotice[]));
  }
  return found;
}

async function subscribers(): Promise<EmailAlert[]> {
  const all: EmailAlert[] = [];
  for (;;) {
    const { data, error } = await getServiceSupabase()
      .from("email_alerts")
      .select("*")
      .eq("status", "on")
      // Whoever has waited longest goes first, in case a daily limit is reached.
      .order("last_sent_at", { ascending: true, nullsFirst: true })
      .order("org_id")
      .range(all.length, all.length + PAGE - 1);
    fail("subscribers", error);
    all.push(...((data ?? []) as EmailAlert[]));
    if (!data || data.length < PAGE) return all;
  }
}

/** What each firm said it wants on My business. */
async function firmsOf(orgIds: string[]): Promise<Map<string, Firm>> {
  const firms = new Map<string, Firm>();
  for (let i = 0; i < orgIds.length; i += IDS_PER_REQUEST) {
    const { data, error } = await getServiceSupabase()
      .from("organisation_profiles")
      .select(FIRM_COLUMNS)
      .in("org_id", orgIds.slice(i, i + IDS_PER_REQUEST));
    fail("firms", error);
    for (const row of data ?? []) firms.set(row.org_id, row);
  }
  return firms;
}

export interface DailyResult {
  subscribers: number;
  sent: number;
  failed: number;
  /** Not reached: out of time, or the email account's limit was hit. */
  left: number;
}

/** Email everyone who has something new. Safe to run again on the same day. */
export async function sendDailyAlerts(
  now = new Date(),
  pauseMs = PAUSE_MS,
): Promise<DailyResult> {
  const result: DailyResult = { subscribers: 0, sent: 0, failed: 0, left: 0 };
  const settings = emailSettings();
  if (!settings) return result;

  const people = await subscribers();
  result.subscribers = people.length;
  if (people.length === 0) return result;

  const firms = await firmsOf(people.map((p) => p.org_id));
  const roofing = await recentTenders(now, FOCUS_TENDER_FILTER);
  // Church and listed building work is only for the firms that picked it.
  const heritageFirm = [...firms.values()].find(doesHeritage);
  const withHeritage = heritageFirm
    ? await recentTenders(now, tenderFilterFor(heritageFirm))
    : roofing;
  if (withHeritage.length === 0) return result;
  const others = await otherNotices(withHeritage.map((t) => t.id));
  const supabase = getServiceSupabase();
  const startedAt = Date.now();

  for (const [i, person] of people.entries()) {
    if (Date.now() - startedAt > BUDGET_MS) {
      result.left = people.length - i;
      break;
    }
    const { data: sends, error: sendsError } = await supabase
      .from("email_alert_sends")
      .select("opportunity_id")
      .eq("org_id", person.org_id)
      .order("sent_at", { ascending: false })
      .limit(PAGE);
    fail("already sent", sendsError);
    const firm = firms.get(person.org_id) ?? null;
    const fresh = newTendersFor(
      { regions: person.regions, on_since: person.on_since!, firm },
      doesHeritage(firm) ? withHeritage : roofing,
      others,
      new Set((sends ?? []).map((s) => s.opportunity_id as string)),
      now,
    );
    if (fresh.length === 0) continue;

    const problem = await sendEmail(
      settings,
      person.email,
      newTendersMessage({
        tenders: fresh,
        regions: person.regions,
        tailored: !!firm && hasRules(firm),
        appUrl: settings.appUrl,
        token: person.token,
        now,
      }),
      {
        token: person.token,
        // If recording it below fails, a second run today can't send it twice.
        idempotencyKey: `tenders/${person.org_id}/${now.toISOString().slice(0, 10)}`,
      },
    );
    if (problem?.endsWith("_quota_exceeded")) {
      result.left = people.length - i;
      break;
    }
    if (problem) {
      result.failed++;
    } else {
      result.sent++;
      const { error } = await supabase.from("email_alert_sends").upsert(
        fresh.map((t) => ({ org_id: person.org_id, opportunity_id: t.id })),
        { onConflict: "org_id,opportunity_id", ignoreDuplicates: true },
      );
      if (error) console.error(`[email-alerts] recording: ${error.message}`);
      await supabase
        .from("email_alerts")
        .update({ last_sent_at: now.toISOString() })
        .eq("org_id", person.org_id);
    }
    await new Promise((r) => setTimeout(r, pauseMs));
  }
  return result;
}
