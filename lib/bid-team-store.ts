// Reading who is on a bid. Server only.

import {
  namePeople,
  tasksLine,
  type BidTeam,
  type Teammate,
} from "@/lib/bid-team";
import type { OrgRole } from "@/lib/org";
import { getAuthUser } from "@/lib/supabase-server";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Colleagues {
  me: string;
  role: OrgRole;
  people: Teammate[];
}

/** Everyone in the firm, or null when the signed-in person is the only one. */
async function getColleagues(orgId: string): Promise<Colleagues | null> {
  const user = await getAuthUser();
  if (!user) return null;
  const { data, error } = await getServiceSupabase()
    .from("org_memberships")
    .select("user_id, email, role")
    .eq("org_id", orgId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to read the team: ${error.message}`);
  const mine = data?.find((m) => m.user_id === user.id);
  if (!mine || data.length < 2) return null;
  return { me: user.id, role: mine.role as OrgRole, people: namePeople(data) };
}

/**
 * The team on one bid. Someone who has left the firm no longer checks it, or
 * nobody could ever download it.
 */
export async function getBidTeam(
  orgId: string,
  opportunityId: string,
): Promise<BidTeam | null> {
  const [colleagues, { data: bid, error }] = await Promise.all([
    getColleagues(orgId),
    getServiceSupabase()
      .from("bid_pipeline")
      .select("checked_by")
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .maybeSingle(),
  ]);
  if (error) throw new Error(`Failed to read who checks: ${error.message}`);
  if (!colleagues) return null;
  const { me, role, people } = colleagues;
  const checker = people.find((p) => p.id === bid?.checked_by)?.id ?? null;
  return {
    me,
    people,
    checker,
    canChangeChecker: !checker || checker === me || role !== "member",
  };
}

/** What the signed-in person has to do on each bid, in words. */
export async function getMyTasks(
  orgId: string,
  opportunityIds: string[],
): Promise<Map<string, string>> {
  const colleagues = opportunityIds.length ? await getColleagues(orgId) : null;
  if (!colleagues) return new Map();
  const { me } = colleagues;
  const supabase = getServiceSupabase();
  const [write, bids] = await Promise.all([
    supabase
      .from("opportunity_questions")
      .select("opportunity_id")
      .eq("org_id", orgId)
      .in("opportunity_id", opportunityIds)
      .eq("assigned_to", me)
      .neq("question_class", "guidance")
      .neq("answer_status", "approved"),
    supabase
      .from("bid_pipeline")
      .select("opportunity_id")
      .eq("org_id", orgId)
      .in("opportunity_id", opportunityIds)
      .eq("checked_by", me),
  ]);
  const checking = (bids.data ?? []).map((b) => b.opportunity_id as string);
  const check = checking.length
    ? await supabase
        .from("opportunity_questions")
        .select("opportunity_id")
        .eq("org_id", orgId)
        .in("opportunity_id", checking)
        .neq("question_class", "guidance")
        .eq("answer_status", "approved")
        .is("signed_off_at", null)
    : { data: [], error: null };
  const error = write.error ?? bids.error ?? check.error;
  if (error) throw new Error(`Failed to read tasks: ${error.message}`);

  const count = (rows: Array<{ opportunity_id: string }> | null, id: string) =>
    (rows ?? []).filter((r) => r.opportunity_id === id).length;
  return new Map(
    opportunityIds.flatMap((id) => {
      const line = tasksLine(count(write.data, id), count(check.data, id));
      return line ? [[id, line] as const] : [];
    }),
  );
}
