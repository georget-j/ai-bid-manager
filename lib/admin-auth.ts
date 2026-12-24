import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { isAdminUser } from "./admin-users";
import { getAuthUser, getSignIn } from "./supabase-server";
import { getServiceSupabase } from "./supabase-service";
import { adminCodeIsFresh, hasPhoneCode, owesCode } from "./session";
import { isGuest } from "./guest";
import { isDemoMode } from "./env";

// An operator runs the site: tender sources, routing and the jobs customers post.
// It has nothing to do with a person's role in their firm; see lib/org.ts. Who is
// one is in lib/admin-users.ts. They also need a phone code from the last day.

/** Whether this address is on an operator's own account. */
export async function isAdminEmail(email: string): Promise<boolean> {
  const supabase = getServiceSupabase();
  const { data } = await supabase.from("admin_users").select("user_id");
  const accounts = await Promise.all(
    (data ?? []).map((row) => supabase.auth.admin.getUserById(row.user_id)),
  );
  return accounts.some(({ data: { user } }) => user?.email === email);
}

type Standing = "ok" | "signed-out" | "no" | "needs-setup" | "needs-code";

async function standing(): Promise<Standing> {
  if (isDemoMode) return "ok";
  const signIn = await getSignIn();
  if (!signIn || isGuest(signIn.user)) return "signed-out";
  if (owesCode(signIn.user, signIn.proof)) return "needs-code";
  if (!(await isAdminUser(signIn.user))) return "no";
  if (!hasPhoneCode(signIn.user)) return "needs-setup";
  return adminCodeIsFresh(signIn.proof) ? "ok" : "needs-code";
}

/** Whether to show the operator's menu. The pages still ask for a phone code. */
export async function isOperatorAccount(): Promise<boolean> {
  if (isDemoMode) return true;
  return isAdminUser(await getAuthUser());
}

/** An operator who has given a phone code in the last day. */
export async function getIsOperator(): Promise<boolean> {
  return (await standing()) === "ok";
}

/** @deprecated Use getIsOperator — "admin" now refers to the per-org role. */
export const getIsAdmin = getIsOperator;

/** For operator pages. Sends anyone else to whatever they need to do first. */
export async function requireOperatorPage(here: string): Promise<void> {
  const next = encodeURIComponent(here);
  switch (await standing()) {
    case "ok":
      return;
    case "signed-out":
      return redirect(`/login?next=${next}`);
    case "needs-code":
      return redirect(`/login/code?next=${next}`);
    case "needs-setup":
      return redirect(`/account?setup=1&next=${next}`);
    default:
      return redirect("/");
  }
}

/**
 * Returns null if the caller has a valid session.
 * Returns a 401 NextResponse if not.
 * Always returns null in DEMO_MODE.
 */
export async function requireAuth(): Promise<NextResponse | null> {
  if (isDemoMode) return null;
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

/**
 * Returns null if the caller is an operator with a fresh phone code.
 * Returns a 401/403 NextResponse if not. Always returns null in DEMO_MODE.
 */
export async function requireOperator(): Promise<NextResponse | null> {
  const now = await standing();
  if (now === "ok") return null;
  if (now === "signed-out") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(
    {
      error:
        now === "no"
          ? "Forbidden — operator access required"
          : "Your phone code has run out. Refresh the page to enter a new one.",
    },
    { status: 403 },
  );
}

/** @deprecated Use requireOperator — "admin" now refers to the per-org role. */
export const requireAdmin = requireOperator;
