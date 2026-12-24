import { NextRequest, NextResponse } from "next/server";
import { tooManyTries } from "@/lib/rate-limit";
import { issueRecoveryCode, spendRecoveryCode } from "@/lib/recovery";
import { problem, readBody } from "@/lib/sign-in";
import { getServerSupabase, getSignIn } from "@/lib/supabase-server";
import { getServiceSupabase } from "@/lib/supabase-service";

/** The second step: a code from their phone, or their recovery code. */
export async function POST(request: NextRequest) {
  const signIn = await getSignIn();
  if (!signIn) return problem("Sign in with your password first.", 401);
  const { user } = signIn;
  const factors = (user.factors ?? []).filter((f) => f.status === "verified");
  if (factors.length === 0) return NextResponse.json({ ok: true });
  const limited = await tooManyTries(["phone_code", user.id]);
  if (limited) return limited;

  const body = await readBody(request);
  if (body.recoveryCode !== undefined) {
    // Lost the phone. Their password has been checked, and this is the second proof.
    if (!(await spendRecoveryCode({ user_id: user.id }, body.recoveryCode))) {
      return problem("That recovery code isn't right, or has been used.", 403);
    }
    const admin = getServiceSupabase();
    for (const { id } of factors) {
      const { error } = await admin.auth.admin.mfa.deleteFactor({
        id,
        userId: user.id,
      });
      if (error) {
        console.error("[auth/code] factor not removed:", error.message);
        return problem("Something went wrong. Try again in a minute.", 503);
      }
    }
    return NextResponse.json({
      ok: true,
      phoneRemoved: true,
      recoveryCode: await issueRecoveryCode(user.id, user.email!),
    });
  }

  const code =
    typeof body.code === "string" ? body.code.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) return problem("Enter the 6 numbers.");
  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factors[0].id,
    code,
  });
  if (error) {
    return problem(
      "That code isn't right. Codes change every 30 seconds, so try the newest one.",
      403,
    );
  }
  return NextResponse.json({ ok: true });
}
