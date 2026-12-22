import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { requireOperator } from "@/lib/admin-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServiceSupabase } from "@/lib/supabase-service";

const PatchSchema = z.object({
  payment_status: z.enum(["due", "invoiced", "paid"]),
});

interface Params {
  params: Promise<{ id: string }>;
}

/** Move a won fee between due, invoiced and paid. Operators only. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const limited = await checkRateLimit(request, "admin_write");
  if (limited) return limited;
  const denied = await requireOperator();
  if (denied) return denied;

  const parsed = PatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { id } = await params;
  const { data, error } = await getServiceSupabase()
    .from("win_fee_agreements")
    .update({
      payment_status: parsed.data.payment_status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("outcome", "won")
    .select("*")
    .maybeSingle();
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) {
    return NextResponse.json({ error: "No won fee found" }, { status: 404 });
  }
  return NextResponse.json({ agreement: data });
}
