import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId, requireOrgRole } from "@/lib/org";
import { getAuthUser } from "@/lib/supabase-server";
import { getServiceSupabase } from "@/lib/supabase-service";
import { isWinFeeEnabled } from "@/lib/win-fee";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

const PaymentSchema = z.object({
  received_on: z.iso
    .date("Enter the date you were paid.")
    // Allows for a business whose local date is ahead of the server's.
    .refine(
      (d) => Date.parse(d) <= Date.now() + 14 * 60 * 60 * 1000,
      "The payment date can't be in the future.",
    ),
  amount: z
    .number("Enter the amount you were paid.")
    .positive("Enter the amount you were paid.")
    .max(999_999_999_999, "That amount is too large."),
});

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Record a payment from the buyer. It creates a fee at the agreed rate. */
export async function POST(request: NextRequest, { params }: Params) {
  if (!isWinFeeEnabled()) return fail("Not available", 404);
  const user = await getAuthUser();
  if (!user) return fail("Unauthorized", 401);
  const denied = await requireOrgRole("admin");
  if (denied) return denied;
  const orgId = await getRequestOrgId();
  if (!orgId) return fail("Unauthorized", 401);

  const parsed = PaymentSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }

  const { id } = await params;
  const supabase = getServiceSupabase();
  const { data: agreement, error: findError } = await supabase
    .from("win_fee_agreements")
    .select("id, fee_rate_bps, outcome")
    .eq("org_id", orgId)
    .eq("opportunity_id", id)
    .maybeSingle();
  if (findError) return fail(findError.message, 500);
  if (!agreement) return fail("No agreement for this tender", 404);
  if (agreement.outcome !== "won") {
    return fail("Record that you won before adding a payment.", 409);
  }

  const { data, error } = await supabase
    .from("win_fee_payments")
    .insert({
      agreement_id: agreement.id,
      org_id: orgId,
      fee_rate_bps: agreement.fee_rate_bps,
      received_on: parsed.data.received_on,
      amount: parsed.data.amount,
      created_by: user.id,
    })
    .select("*")
    .single();
  // 23503: the result was changed away from a win a moment ago.
  if (error?.code === "23503") {
    return fail("Record that you won before adding a payment.", 409);
  }
  if (error) return fail(error.message, 500);
  return NextResponse.json({ payment: data }, { status: 201 });
}
