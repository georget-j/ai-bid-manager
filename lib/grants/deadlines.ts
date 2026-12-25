import { getServiceSupabase } from "@/lib/supabase-service";
import { daysUntil } from "@/lib/dates";
import { grantDeadlinesMessage } from "@/lib/email-alerts/messages";
import { emailSettings, sendEmail } from "@/lib/email-alerts/send";
import { getEmailAlert } from "@/lib/email-alerts/store";

// Upcoming grant-application deadlines + an email digest. An application = a grant-linked
// response draft still being worked (stage drafting/submitted) whose grant deadline is
// within the window.

export interface DeadlineItem {
  draftId: string;
  title: string;
  funder: string | null;
  deadlineAt: string;
  daysLeft: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function pickGrant(row: any): any {
  return Array.isArray(row?.grant) ? row.grant[0] : row?.grant;
}

/** All orgs' upcoming grant-application deadlines, grouped by org. */
export async function collectDeadlineDigests(
  withinDays = 14,
): Promise<Map<string, DeadlineItem[]>> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("response_drafts")
    .select(
      "id, rfp_title, org_id, stage, grant:grants(title, funder_name, deadline_at)",
    )
    .not("grant_id", "is", null)
    .neq("status", "archived")
    .in("stage", ["drafting", "submitted"]);
  if (error)
    throw new Error(`Failed to collect deadline digests: ${error.message}`);

  const now = Date.now();
  const horizon = now + withinDays * 86_400_000;
  const byOrg = new Map<string, DeadlineItem[]>();

  for (const row of data ?? []) {
    const g = pickGrant(row);
    if (!g?.deadline_at) continue;
    const t = new Date(g.deadline_at).getTime();
    if (Number.isNaN(t) || t < now || t > horizon) continue;
    const item: DeadlineItem = {
      draftId: row.id as string,
      title: (g.title as string) ?? (row.rfp_title as string),
      funder: (g.funder_name as string) ?? null,
      deadlineAt: g.deadline_at as string,
      daysLeft: daysUntil(g.deadline_at as string, now),
    };
    const arr = byOrg.get(row.org_id as string) ?? [];
    arr.push(item);
    byOrg.set(row.org_id as string, arr);
  }
  return byOrg;
}

/**
 * Email a firm its deadlines. Only goes to an address that agreed to our emails, with
 * a link to stop them. Returns whether it went.
 */
export async function sendDeadlineDigest(
  orgId: string,
  items: DeadlineItem[],
  now = new Date(),
): Promise<boolean> {
  const settings = emailSettings();
  if (!settings || items.length === 0) return false;
  const alert = await getEmailAlert(orgId);
  if (alert?.status !== "on") return false;

  const failed = await sendEmail(
    settings,
    alert.email,
    grantDeadlinesMessage({
      grants: [...items]
        .sort((a, b) => a.daysLeft - b.daysLeft)
        .map((i) => ({
          ...i,
          link: `${settings.appUrl}/rfp/drafts/${i.draftId}`,
        })),
      appUrl: settings.appUrl,
      token: alert.token,
    }),
    {
      token: alert.token,
      idempotencyKey: `grant-deadlines/${orgId}/${now.toISOString().slice(0, 10)}`,
    },
  );
  return !failed;
}
