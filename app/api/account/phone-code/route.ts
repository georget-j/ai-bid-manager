import { NextRequest, NextResponse } from "next/server";
import { isOperatorAccount } from "@/lib/admin-auth";
import { isGuest } from "@/lib/guest";
import { PRODUCT_NAME } from "@/lib/product";
import { tooManyTries } from "@/lib/rate-limit";
import { issueRecoveryCode, recoveryCodeDate } from "@/lib/recovery";
import { hasPhoneCode } from "@/lib/session";
import { confirmPassword, problem, readBody } from "@/lib/sign-in";
import { getAuthUser, getServerSupabase } from "@/lib/supabase-server";

async function account() {
  const user = await getAuthUser();
  return user && !isGuest(user) ? user : null;
}

/** Starts setting up phone codes. Nothing changes until PUT confirms one. */
export async function POST(request: NextRequest) {
  const user = await account();
  if (!user) return problem("Sign in first.", 401);
  if (hasPhoneCode(user)) return problem("Phone codes are already on.");
  const wrong = await confirmPassword(user, (await readBody(request)).password);
  if (wrong) return wrong;

  const supabase = await getServerSupabase();
  // Clear away any they started and didn't finish.
  for (const factor of user.factors ?? []) {
    await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: PRODUCT_NAME,
  });
  if (error) {
    console.error("[account/phone-code]", error.message);
    return problem("We couldn't start that. Try again in a minute.", 503);
  }
  return NextResponse.json({
    ok: true,
    factorId: data.id,
    qr: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  });
}

/** Turns phone codes on, once they have shown one that works. */
export async function PUT(request: NextRequest) {
  const user = await account();
  if (!user) return problem("Sign in first.", 401);
  if (hasPhoneCode(user)) return problem("Phone codes are already on.");
  const limited = await tooManyTries(["phone_code", user.id]);
  if (limited) return limited;
  const body = await readBody(request);
  const code =
    typeof body.code === "string" ? body.code.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code) || typeof body.factorId !== "string") {
    return problem("Enter the 6 numbers.");
  }
  // This also signs every other device out.
  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: body.factorId,
    code,
  });
  if (error) {
    return problem(
      "That code isn't right. Codes change every 30 seconds, so try the newest one.",
      403,
    );
  }
  // Without a recovery code, a lost phone would lock them out for good.
  const recoveryCode = (await recoveryCodeDate(user.id))
    ? null
    : await issueRecoveryCode(user.id, user.email!);
  return NextResponse.json({ ok: true, recoveryCode });
}

/** Turns phone codes off. */
export async function DELETE(request: NextRequest) {
  const user = await account();
  if (!user) return problem("Sign in first.", 401);
  if (await isOperatorAccount()) {
    return problem("An account that runs the site has to keep phone codes on.");
  }
  const wrong = await confirmPassword(user, (await readBody(request)).password);
  if (wrong) return wrong;
  const supabase = await getServerSupabase();
  for (const factor of user.factors ?? []) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (error) {
      console.error("[account/phone-code]", error.message);
      return problem("We couldn't turn that off. Try again in a minute.", 503);
    }
  }
  return NextResponse.json({ ok: true });
}
