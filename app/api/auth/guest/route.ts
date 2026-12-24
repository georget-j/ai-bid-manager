import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { isGuest, newGuestEmail } from "@/lib/guest";
import { getOrCreateOrgForUser } from "@/lib/org";
import { checkRateLimit } from "@/lib/rate-limit";
import { problem } from "@/lib/sign-in";
import { getAuthUser, getServerSupabase } from "@/lib/supabase-server";
import { getServiceSupabase } from "@/lib/supabase-service";

const TRY_AGAIN = "We couldn't start that. Wait a minute, then try again.";

/** Starts a guest visit. Someone already here keeps the session they have. */
export async function POST(request: Request) {
  if (await getAuthUser()) return NextResponse.json({ ok: true });
  const limited = await checkRateLimit(request, "guest");
  if (limited) {
    return problem("Too many guest visits from here. Try again later.", 429);
  }

  // A hidden account with a password nobody knows, signed in to this browser.
  const email = newGuestEmail();
  const password = randomBytes(32).toString("base64url");
  const admin = getServiceSupabase();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { is_guest: true },
  });
  if (error || !created.user) {
    console.error("[auth/guest] not created:", error?.message);
    return problem(TRY_AGAIN, 503);
  }
  try {
    await getOrCreateOrgForUser(created.user.id, null);
    const supabase = await getServerSupabase();
    const { data, error: signInError } = await supabase.auth.signInWithPassword(
      { email, password },
    );
    if (signInError || !isGuest(data.user)) {
      throw new Error(signInError?.message ?? "no session");
    }
  } catch (reason) {
    console.error("[auth/guest] not signed in:", reason);
    await admin.auth.admin.deleteUser(created.user.id).catch(() => undefined);
    return problem(TRY_AGAIN, 503);
  }
  return NextResponse.json({ ok: true });
}
