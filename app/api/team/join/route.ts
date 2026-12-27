import { NextRequest, NextResponse } from "next/server";
import { isGuest } from "@/lib/guest";
import { moveByInvite, whyCannotLeave } from "@/lib/join-firm";
import { findInvite } from "@/lib/org";
import { problem, readBody } from "@/lib/sign-in";
import { getAuthUser } from "@/lib/supabase-server";

const RUN_OUT =
  "This invitation has run out, or was sent to a different email address. Ask for a new one.";

/** Moves someone who already has an account to the firm that invited them. */
export async function POST(request: NextRequest) {
  const user = await getAuthUser();
  if (!user?.email || isGuest(user)) return problem("Sign in first.", 401);
  const { invite: token } = await readBody(request);
  const email = user.email.toLowerCase();
  const invite =
    typeof token === "string" && token ? await findInvite(token, email) : null;
  if (!invite) return problem(RUN_OUT);
  try {
    const stuck = await whyCannotLeave(user.id);
    if (stuck) return problem(stuck, 409);
    return (await moveByInvite(invite, user.id, email))
      ? NextResponse.json({ ok: true })
      : problem(RUN_OUT);
  } catch (reason) {
    console.error("[team/join]", reason);
    return problem("We couldn't do that. Try again in a minute.", 503);
  }
}
