import { isGuest as isGuestUser } from "@/lib/guest";
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase-server";
import { isOperatorAccount } from "@/lib/admin-auth";
import { getRequestOrgRole } from "@/lib/org";
import { isDemoMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  if (isDemoMode) {
    return NextResponse.json({
      isOperator: true,
      role: "owner",
      email: null,
      isGuest: false,
      // Back-compat: some clients still read isAdmin.
      isAdmin: true,
    });
  }
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({
      isOperator: false,
      role: null,
      email: null,
      isGuest: false,
      isAdmin: false,
    });
  }
  const [isOperator, role] = await Promise.all([
    isOperatorAccount(),
    getRequestOrgRole(),
  ]);
  const isGuest = isGuestUser(user);
  return NextResponse.json({
    isOperator,
    role,
    email: isGuest ? null : (user.email ?? null),
    isGuest,
    isAdmin: isOperator,
  });
}
