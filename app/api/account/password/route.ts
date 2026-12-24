import { NextRequest, NextResponse } from "next/server";
import { isGuest } from "@/lib/guest";
import { passwordProblem } from "@/lib/password";
import { hasPhoneCode } from "@/lib/session";
import {
  confirmPassword,
  problem,
  readBody,
  setPasswordAndSignIn,
} from "@/lib/sign-in";
import { getAuthUser } from "@/lib/supabase-server";

/** Changes the password, and signs every other device out. */
export async function POST(request: NextRequest) {
  const user = await getAuthUser();
  if (!user || isGuest(user)) return problem("Sign in first.", 401);
  const body = await readBody(request);
  const weak = await passwordProblem(body.newPassword, user.email!);
  if (weak) return problem(weak);
  const wrong = await confirmPassword(user, body.password);
  if (wrong) return wrong;

  const done = await setPasswordAndSignIn(
    user.id,
    user.email!,
    body.newPassword as string,
  );
  if ("changed" in done) {
    return done.changed
      ? NextResponse.json({ ok: true, signInAgain: true })
      : problem("We couldn't change it. Try again in a minute.", 503);
  }
  return NextResponse.json({ ok: true, needsCode: hasPhoneCode(done.user) });
}
