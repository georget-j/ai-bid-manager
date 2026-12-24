import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { getServiceSupabase } from "./supabase-service";
import { getAuthUser } from "./supabase-server";
import { isGuest } from "./guest";

const isDemoMode =
  process.env.DEMO_MODE === "true" && process.env.NODE_ENV !== "production";

export type OrgRole = "owner" | "admin" | "member";
const ROLE_RANK: Record<OrgRole, number> = { member: 1, admin: 2, owner: 3 };

/** Returns the org_id for the authenticated user, or null in demo mode. */
export async function getRequestOrgId(): Promise<string | null> {
  if (isDemoMode) return null;
  const user = await getAuthUser();
  if (!user) return null;
  return getOrgIdForUser(user.id);
}

/** The authenticated user's role within their org ('owner' in demo mode). */
export async function getRequestOrgRole(): Promise<OrgRole | null> {
  if (isDemoMode) return "owner";
  const user = await getAuthUser();
  if (!user) return null;
  const supabase = getServiceSupabase();
  const { data } = await supabase
    .from("org_memberships")
    .select("role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  return (data?.role as OrgRole | undefined) ?? null;
}

/**
 * Returns null if the caller's org role is at least `min` (owner>admin>member),
 * otherwise a 401/403 NextResponse. Null in demo mode.
 */
export async function requireOrgRole(
  min: OrgRole,
): Promise<NextResponse | null> {
  if (isDemoMode) return null;
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (isGuest(user) && min !== "member") {
    return NextResponse.json(
      { error: "Guest workspaces cannot manage organisation access" },
      { status: 403 },
    );
  }
  const role = await getRequestOrgRole();
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (ROLE_RANK[role] < ROLE_RANK[min]) {
    return NextResponse.json(
      { error: "Forbidden — insufficient organisation role" },
      { status: 403 },
    );
  }
  return null;
}

/**
 * Whether someone with this role may give or take away another role. Only an
 * owner decides who the owners are, or an admin could take the firm from them.
 */
export const canManageRole = (mine: OrgRole | null, theirs: OrgRole) =>
  mine === "owner" || (mine === "admin" && theirs !== "owner");

export const OWNERS_ONLY = "Only an owner can add, change or remove an owner.";

export interface Invite {
  id: string;
  org_id: string;
  role: OrgRole;
}

/**
 * The invitation behind a link, if it is still open and was meant for this email.
 * The link is the proof: anyone can type a colleague's address when signing up.
 */
export async function findInvite(
  token: string,
  email: string,
): Promise<Invite | null> {
  const { data } = await getServiceSupabase()
    .from("org_invitations")
    .select("id, org_id, role, email")
    .eq("token", token)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return data?.email.toLowerCase() === email ? data : null;
}

/** Takes the invitation, so one link can't let two people in. */
export async function claimInvite(invite: Invite): Promise<boolean> {
  const { data, error } = await getServiceSupabase()
    .from("org_invitations")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", invite.id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(`Invitation not claimed: ${error.message}`);
  return Boolean(data?.length);
}

/** Puts a new account in the firm that invited it. */
export async function joinByInvite(
  invite: Invite,
  userId: string,
  email: string,
): Promise<void> {
  if (!(await claimInvite(invite))) throw new Error("Invitation already used");
  const { error } = await getServiceSupabase()
    .from("org_memberships")
    .insert({
      org_id: invite.org_id,
      user_id: userId,
      email,
      role: invite.role,
    });
  if (error) throw new Error(`Failed to join org: ${error.message}`);
}

/** Looks up the first org the user belongs to. */
export async function getOrgIdForUser(userId: string): Promise<string | null> {
  const supabase = getServiceSupabase();
  const { data } = await supabase
    .from("org_memberships")
    .select("org_id")
    .eq("user_id", userId)
    .limit(1)
    .single();
  return data?.org_id ?? null;
}

/**
 * On first login: creates a private org for the user if they have none.
 * Anonymous users are supported: they receive a private "Guest workspace"
 * while a synthetic membership email keeps the existing schema unchanged.
 *
 * Each user gets their own isolated org — data isolation is enforced by org_id.
 */
export async function getOrCreateOrgForUser(
  userId: string,
  email?: string | null,
): Promise<string> {
  const supabase = getServiceSupabase();
  const normalizedEmail = email?.trim().toLowerCase() || null;

  // Already a member of an org?
  const existing = await getOrgIdForUser(userId);
  if (existing) {
    // If an anonymous account is later upgraded to a real email identity,
    // replace the synthetic membership email while preserving the same org/data.
    if (normalizedEmail) {
      await supabase
        .from("org_memberships")
        .update({ email: normalizedEmail })
        .eq("org_id", existing)
        .eq("user_id", userId)
        .like("email", "guest-%@anonymous.local");
      await supabase
        .from("orgs")
        .update({ name: normalizedEmail })
        .eq("id", existing)
        .eq("name", "Guest workspace");
    }
    return existing;
  }

  const membershipEmail =
    normalizedEmail ?? `guest-${userId}@anonymous.local`;
  const orgName = normalizedEmail ?? "Guest workspace";

  // Named after the account, not the email: two emails can look the same once
  // the punctuation is gone. It also stops two sign-ins at once making two firms.
  const insertOrg = (slug: string) =>
    supabase.from("orgs").insert({ name: orgName, slug }).select("id").single();
  let { data: newOrg, error } = await insertOrg(`firm-${userId}`);
  if (error?.code === "23505") {
    const madeMeanwhile = await getOrgIdForUser(userId);
    if (madeMeanwhile) return madeMeanwhile;
    // They have left the firm they started, so they need another.
    ({ data: newOrg, error } = await insertOrg(`firm-${randomUUID()}`));
  }

  if (error || !newOrg) {
    throw new Error(`Failed to create org: ${error?.message}`);
  }

  const { error: joinError } = await supabase
    .from("org_memberships")
    .upsert(
      {
        org_id: newOrg.id,
        user_id: userId,
        email: membershipEmail,
        role: "owner",
      },
      { onConflict: "org_id,user_id" },
    );
  if (joinError) throw new Error(`Failed to join org: ${joinError.message}`);

  return newOrg.id;
}
