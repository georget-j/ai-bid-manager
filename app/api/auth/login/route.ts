import { NextRequest, NextResponse } from "next/server";
import { tooManyTries } from "@/lib/rate-limit";
import { hasPhoneCode } from "@/lib/session";
import { BUSY, problem, readBody, readEmail, startSession } from "@/lib/sign-in";

export async function POST(request: NextRequest) {
  const { email: typed, password } = await readBody(request);
  const email = readEmail(typed);
  if (!email) return problem("Check your email address.");
  if (typeof password !== "string" || !password) {
    return problem("Enter your password.");
  }
  const limited = await tooManyTries(
    ["sign_in_ip", request],
    ["sign_in_person", request, email],
    ["sign_in_account", email],
  );
  if (limited) return limited;

  const started = await startSession(email, password);
  if ("error" in started) {
    return started.error === "busy"
      ? problem(BUSY, 503)
      : problem("That email and password don't match.", 401);
  }
  return NextResponse.json({ ok: true, needsCode: hasPhoneCode(started.user) });
}
