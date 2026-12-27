import { NextRequest, NextResponse } from "next/server";
import { passwordProblem } from "@/lib/password";
import { tooManyTries } from "@/lib/rate-limit";
import { issueRecoveryCode, spendRecoveryCode } from "@/lib/recovery";
import { hasPhoneCode } from "@/lib/session";
import {
  problem,
  readBody,
  readEmail,
  setPasswordAndSignIn,
} from "@/lib/sign-in";

/** Forgotten password: the recovery code lets them choose a new one. */
export async function POST(request: NextRequest) {
  const body = await readBody(request);
  const email = readEmail(body.email);
  if (!email) return problem("Check your email address.");
  const limited = await tooManyTries(
    ["recover", request],
    ["sign_in_account", email],
  );
  if (limited) return limited;
  // Before the code is used up, so a weak password doesn't cost them it.
  const weak = await passwordProblem(body.password, email);
  if (weak) return problem(weak);

  const userId = await spendRecoveryCode({ email }, body.recoveryCode);
  if (!userId) {
    return problem("That email and recovery code don't match.", 403);
  }
  const started = await setPasswordAndSignIn(
    userId,
    email,
    body.password as string,
  );
  if ("changed" in started) {
    if (started.changed) {
      return problem("Your password is changed. Sign in with the new one.", 503);
    }
    // Nothing happened, so they need a code that still works.
    return NextResponse.json(
      {
        error: "We couldn't change your password. Try again with this new code.",
        recoveryCode: await issueRecoveryCode(userId, email),
      },
      { status: 503 },
    );
  }
  // One code must not get past both the password and the phone, so whoever still
  // owes a phone code isn't shown the next recovery code.
  return hasPhoneCode(started.user)
    ? NextResponse.json({ ok: true, needsCode: true })
    : NextResponse.json({
        ok: true,
        recoveryCode: await issueRecoveryCode(userId, email),
      });
}
