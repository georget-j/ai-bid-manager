import { NextRequest, NextResponse } from "next/server";
import { passwordProblem } from "@/lib/password";
import { cameByLink, owesCode } from "@/lib/session";
import { problem, readBody, setPasswordAndSignIn } from "@/lib/sign-in";
import { getSignIn } from "@/lib/supabase-server";

/**
 * Sets a password without the old one, for someone who has just opened an emailed
 * link. Anyone else changes it on their account page, which asks for the old one.
 */
export async function POST(request: NextRequest) {
  const signIn = await getSignIn();
  if (
    !signIn ||
    owesCode(signIn.user, signIn.proof) ||
    !cameByLink(signIn.proof)
  ) {
    return problem("That link has run out. Ask for a new one.", 403);
  }
  const { password } = await readBody(request);
  const email = signIn.user.email!;
  const weak = await passwordProblem(password, email);
  if (weak) return problem(weak);
  const done = await setPasswordAndSignIn(
    signIn.user.id,
    email,
    password as string,
  );
  return "changed" in done && !done.changed
    ? problem("We couldn't change your password. Try again in a minute.", 503)
    : NextResponse.json({ ok: true });
}
