import { NextRequest, NextResponse } from "next/server";
import { isGuest, isReservedEmail } from "@/lib/guest";
import { findInvite, joinByInvite } from "@/lib/org";
import { passwordProblem } from "@/lib/password";
import { tooManyTries } from "@/lib/rate-limit";
import { issueRecoveryCode } from "@/lib/recovery";
import {
  problem,
  readBody,
  readEmail,
  setPasswordAndSignIn,
} from "@/lib/sign-in";
import { getAuthUser } from "@/lib/supabase-server";
import { getServiceSupabase } from "@/lib/supabase-service";

/** Creates an account, signs in, and returns its recovery code. */
export async function POST(request: NextRequest) {
  const body = await readBody(request);
  const email = readEmail(body.email);
  if (!email || isReservedEmail(email)) {
    return problem("Check your email address.");
  }
  const limited = await tooManyTries(["sign_up", request]);
  if (limited) return limited;
  const weak = await passwordProblem(body.password, email);
  if (weak) return problem(weak);
  const password = body.password as string;

  const invite =
    typeof body.invite === "string" && body.invite
      ? await findInvite(body.invite, email)
      : null;
  if (body.invite && !invite) {
    return problem(
      "This invitation has run out, or was sent to a different email address. Use the address it was sent to, or ask for a new one.",
    );
  }

  const admin = getServiceSupabase();
  // A guest becomes the new account, so the work they have done stays with
  // them. Someone invited to a team joins that team instead.
  const visitor = invite ? null : await getAuthUser();
  const keep = isGuest(visitor) ? visitor : null;
  const login = { email, password, email_confirm: true };
  const { data, error } = keep
    ? await admin.auth.admin.updateUserById(keep.id, {
        ...login,
        user_metadata: { is_guest: false },
      })
    : await admin.auth.admin.createUser(login);
  if (error || !data.user) {
    if (error?.code === "email_exists") {
      return problem("That email already has an account. Sign in instead.");
    }
    console.error("[auth/signup]", error?.message);
    return problem("We couldn't create that. Try again in a minute.", 503);
  }

  if (invite) {
    try {
      await joinByInvite(invite, data.user.id, email);
    } catch (reason) {
      console.error("[auth/signup] invite:", reason);
      await admin.auth.admin.deleteUser(data.user.id).catch(() => undefined);
      return problem("That invitation has already been used. Ask for a new one.");
    }
  }

  const started = await setPasswordAndSignIn(data.user.id, email, password);
  if ("changed" in started) {
    return problem("Your account is ready. Sign in to carry on.", 503);
  }
  return NextResponse.json({
    ok: true,
    // The account works without one, and they can make one on their account page.
    recoveryCode: await issueRecoveryCode(data.user.id, email).catch((reason) => {
      console.error("[auth/signup]", reason);
      return null;
    }),
  });
}
