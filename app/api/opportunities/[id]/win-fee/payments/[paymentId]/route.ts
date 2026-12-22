import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId, requireOrgRole } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";
import { isWinFeeEnabled } from "@/lib/win-fee";

interface Params {
  params: Promise<{ id: string; paymentId: string }>;
}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Remove a payment entered by mistake. Not once its fee has been invoiced. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  if (!isWinFeeEnabled()) return fail("Not available", 404);
  const denied = await requireOrgRole("admin");
  if (denied) return denied;
  const orgId = await getRequestOrgId();
  if (!orgId) return fail("Unauthorized", 401);

  const { paymentId } = await params;
  const { data, error } = await getServiceSupabase()
    .from("win_fee_payments")
    .delete()
    .eq("id", paymentId)
    .eq("org_id", orgId)
    .eq("fee_status", "due")
    .select("id")
    .maybeSingle();
  if (error) return fail(error.message, 500);
  if (!data) {
    return fail("This fee has been invoiced, so it can't be removed.", 409);
  }
  return NextResponse.json({ ok: true });
}
