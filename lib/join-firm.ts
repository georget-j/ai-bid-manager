// Moving an account that already exists into the firm that invited it. New accounts
// join as they are made: see joinByInvite in lib/org.ts.

import { getPlan, isBillingEnabled } from "@/lib/billing";
import { claimInvite, getOrgIdForUser, type Invite } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";

/** What to call a firm on an invitation: its own name, or its owner's email. */
export async function firmName(orgId: string): Promise<string> {
  const supabase = getServiceSupabase();
  const [{ data: profile }, { data: org }] = await Promise.all([
    supabase
      .from("organisation_profiles")
      .select("name")
      .eq("org_id", orgId)
      .maybeSingle(),
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
  ]);
  return profile?.name?.trim() || org?.name || "your colleague's firm";
}

/**
 * Why this account can't leave its firm for another, or null if it can. The last
 * owner must not leave colleagues with nobody in charge.
 */
export async function whyCannotLeave(userId: string): Promise<string | null> {
  const orgId = await getOrgIdForUser(userId);
  if (!orgId) return null;
  const { data, error } = await getServiceSupabase()
    .from("org_memberships")
    .select("user_id, role")
    .eq("org_id", orgId);
  if (error) throw new Error(`Failed to read the firm: ${error.message}`);
  const others = (data ?? []).filter((m) => m.user_id !== userId);
  if (others.length === 0) {
    // Nobody would be left to cancel it.
    return isBillingEnabled() && (await getPlan(orgId)).state !== "none"
      ? "Your firm has a paid plan. Cancel it under Your plan first."
      : null;
  }
  const isOwner = data?.some((m) => m.user_id === userId && m.role === "owner");
  return isOwner && !others.some((m) => m.role === "owner")
    ? "You're the only owner of your firm. Make a colleague an owner on your Team page first."
    : null;
}

/**
 * Moves an account that already exists to the firm that invited it. Someone
 * belongs to one firm at a time, so whatever they did in the old one stays there.
 * False if the invitation has been used meanwhile.
 */
export async function moveByInvite(
  invite: Invite,
  userId: string,
  email: string,
): Promise<boolean> {
  if (!(await claimInvite(invite))) return false;
  const supabase = getServiceSupabase();
  const place = { org_id: invite.org_id, role: invite.role, email };
  const { data, error } = (await getOrgIdForUser(userId))
    ? await supabase
        .from("org_memberships")
        .update(place)
        .eq("user_id", userId)
        .select("id")
    : await supabase
        .from("org_memberships")
        .insert({ ...place, user_id: userId })
        .select("id");
  if (error || !data?.length) {
    // They haven't moved, so the invitation should still work.
    await supabase
      .from("org_invitations")
      .update({ status: "pending", accepted_at: null })
      .eq("id", invite.id);
    throw new Error(`Failed to move firm: ${error?.message}`);
  }
  return true;
}
