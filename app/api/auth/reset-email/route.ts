import { NextRequest, NextResponse } from "next/server";
import { isAdminEmail } from "@/lib/admin-auth";
import { tooManyTries } from "@/lib/rate-limit";
import { problem, readBody, readEmail } from "@/lib/sign-in";
import { getServerSupabase } from "@/lib/supabase-server";

/**
 * Emails a link to choose a new password, to the people who run the site only.
 * Everyone else uses their recovery code until the site can send email.
 */
export async function POST(request: NextRequest) {
  const email = readEmail((await readBody(request)).email);
  if (!email) return problem("Check your email address.");
  const limited = await tooManyTries(["recover", request]);
  if (limited) return limited;

  if (await isAdminEmail(email)) {
    const site = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const supabase = await getServerSupabase();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${site}/auth/callback?redirectTo=/auth/update-password`,
    });
    if (error) console.error("[auth/reset-email]", error.message);
  }
  // The same answer either way, so this doesn't say who runs the site.
  return NextResponse.json({ ok: true });
}
