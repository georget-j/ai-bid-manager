import { NextRequest, NextResponse } from "next/server";
import { requireOperator } from "@/lib/admin-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServiceSupabase } from "@/lib/supabase-service";
import { isWinFeeEnabled, WIN_FEE_SELECT } from "@/lib/win-fee";

export const dynamic = "force-dynamic";

/** Every agreement and its payments, across all businesses, newest first. Operators only. */
export async function GET(request: NextRequest) {
  const limited = await checkRateLimit(request, "admin_read");
  if (limited) return limited;
  const denied = await requireOperator();
  if (denied) return denied;
  if (!isWinFeeEnabled()) {
    return NextResponse.json({ enabled: false, agreements: [] });
  }

  const { data, error } = await getServiceSupabase()
    .from("win_fee_agreements")
    .select(WIN_FEE_SELECT)
    .order("accepted_at", { ascending: false })
    .limit(500);
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ enabled: true, agreements: data ?? [] });
}
