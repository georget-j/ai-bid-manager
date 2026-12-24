import { NextRequest, NextResponse } from "next/server";
import { isGuest } from "@/lib/guest";
import { issueRecoveryCode } from "@/lib/recovery";
import { confirmPassword, problem, readBody } from "@/lib/sign-in";
import { getAuthUser } from "@/lib/supabase-server";

/** Makes a new recovery code. The old one stops working. */
export async function POST(request: NextRequest) {
  const user = await getAuthUser();
  if (!user || isGuest(user)) return problem("Sign in first.", 401);
  const wrong = await confirmPassword(user, (await readBody(request)).password);
  if (wrong) return wrong;
  return NextResponse.json({
    ok: true,
    recoveryCode: await issueRecoveryCode(user.id, user.email!),
  });
}
