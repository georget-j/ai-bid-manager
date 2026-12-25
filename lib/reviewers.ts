import { getEmailAlert } from "@/lib/email-alerts/store";
import { getServiceSupabase } from "@/lib/supabase-service";

// Who in a firm looks at an answer, and which address may be emailed about it. The
// routing settings are shared by every firm, so the addresses in them mean nothing
// unless they belong to someone in the firm whose answer it is.

interface Member {
  email: string;
  role: string;
}

/** Owners first, then admins. Guests have a made-up address, so they're left out. */
async function members(orgId: string): Promise<Member[]> {
  const { data, error } = await getServiceSupabase()
    .from("org_memberships")
    .select("email, role")
    .eq("org_id", orgId)
    .order("created_at");
  if (error) throw new Error(`Failed to load the firm: ${error.message}`);
  const rank = (m: Member) => ["owner", "admin"].indexOf(m.role);
  return ((data ?? []) as Member[])
    .filter((m) => m.email && !m.email.endsWith("@anonymous.local"))
    .sort((a, b) => (rank(a) < 0 ? 2 : rank(a)) - (rank(b) < 0 ? 2 : rank(b)));
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The person in this firm who should look: the one named in the settings if they are
 * in it, or whoever runs it. Null when there is nobody, or nobody but `not`.
 */
export async function reviewerFor(
  orgId: string | null,
  named: string | null | undefined,
  not?: string,
): Promise<string | null> {
  if (!orgId) return null;
  const people = (await members(orgId)).filter(
    (m) => !not || !same(m.email, not),
  );
  const chosen =
    people.find((m) => named && same(m.email, named)) ??
    people.find((m) => m.role !== "member");
  return chosen?.email ?? null;
}

/**
 * The link that stops our emails, if this address agreed to get them. Null means don't
 * email it: nobody checks the address an account signs up with, so it can be a
 * stranger's.
 */
export async function emailTokenFor(
  orgId: string | null,
  email: string,
): Promise<string | null> {
  if (!orgId) return null;
  const alert = await getEmailAlert(orgId);
  return alert?.status === "on" && same(alert.email, email)
    ? alert.token
    : null;
}
