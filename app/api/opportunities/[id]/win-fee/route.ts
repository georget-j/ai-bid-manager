import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId, requireOrgRole } from "@/lib/org";
import { getAuthUser } from "@/lib/supabase-server";
import { getServiceSupabase } from "@/lib/supabase-service";
import {
  canChangeOutcome,
  isWinFeeEnabled,
  WIN_FEE_SELECT,
  winFeeTerms,
  WIN_FEE_RATE_BPS,
  WIN_FEE_TERMS_VERSION,
  type WinFeeAgreementRow,
} from "@/lib/win-fee";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

const AcceptSchema = z.object({
  signatory_name: z.string().trim().min(2, "Enter your full name.").max(200),
  signatory_role: z.string().trim().min(2, "Enter your role.").max(200),
  accepted: z.literal(true, "Tick the box to agree to the terms."),
  terms_version: z.string(),
});

const OutcomeSchema = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("won"),
    award_value: z
      .number("Enter the contract value as a number.")
      .positive("Enter a contract value above zero.")
      .max(999_999_999_999, "That value is too large.")
      .nullish(),
  }),
  z.object({ outcome: z.enum(["pending", "lost", "withdrawn"]) }),
]);

const PIPELINE_STATUS = {
  pending: "submitted",
  won: "won",
  lost: "lost",
  withdrawn: "no-bid",
} as const;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function findAgreement(orgId: string, opportunityId: string) {
  const { data, error } = await getServiceSupabase()
    .from("win_fee_agreements")
    .select(WIN_FEE_SELECT)
    .eq("org_id", orgId)
    .eq("opportunity_id", opportunityId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as WinFeeAgreementRow | null;
}

/** The terms on offer for this tender and, once agreed, the org's agreement. */
export async function GET(_request: NextRequest, { params }: Params) {
  if (!isWinFeeEnabled()) return NextResponse.json({ enabled: false });
  const orgId = await getRequestOrgId();
  if (!orgId) return fail("Unauthorized", 401);

  const { id } = await params;
  const { data: opp } = await getServiceSupabase()
    .from("opportunities")
    .select("title, buyer_name, value_amount")
    .eq("id", id)
    .maybeSingle();
  if (!opp) return fail("Tender not found", 404);

  return NextResponse.json({
    enabled: true,
    agreement: await findAgreement(orgId, id),
    offer: {
      rate_bps: WIN_FEE_RATE_BPS,
      terms_version: WIN_FEE_TERMS_VERSION,
      terms: winFeeTerms({ title: opp.title, buyerName: opp.buyer_name }),
      // Some notices carry a placeholder such as £1. Don't quote a fee on it.
      notice_value:
        Number(opp.value_amount) >= 1_000 ? Number(opp.value_amount) : null,
    },
  });
}

/** Agree to the terms for this tender. */
export async function POST(request: NextRequest, { params }: Params) {
  if (!isWinFeeEnabled()) return fail("Not available", 404);

  const user = await getAuthUser();
  if (!user) return fail("Unauthorized", 401);
  // A guest has no verified email, so there would be nobody to hold to it.
  if (user.user_metadata?.is_guest === true || !user.email) {
    return fail("Sign in with your email address to agree to the terms.", 403);
  }
  const denied = await requireOrgRole("admin");
  if (denied) return denied;
  const orgId = await getRequestOrgId();
  if (!orgId) return fail("Unauthorized", 401);

  const parsed = AcceptSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }
  if (parsed.data.terms_version !== WIN_FEE_TERMS_VERSION) {
    return fail("The terms have changed. Reload the page to read them.", 409);
  }

  const { id } = await params;
  const supabase = getServiceSupabase();
  const { data: opp } = await supabase
    .from("opportunities")
    .select("title, buyer_name, value_amount")
    .eq("id", id)
    .maybeSingle();
  if (!opp) return fail("Tender not found", 404);

  const { data, error } = await supabase
    .from("win_fee_agreements")
    .insert({
      org_id: orgId,
      opportunity_id: id,
      opportunity_title: opp.title,
      buyer_name: opp.buyer_name,
      notice_value: opp.value_amount,
      fee_rate_bps: WIN_FEE_RATE_BPS,
      terms_version: WIN_FEE_TERMS_VERSION,
      terms_text: winFeeTerms({
        title: opp.title,
        buyerName: opp.buyer_name,
      }).join("\n\n"),
      signatory_name: parsed.data.signatory_name,
      signatory_role: parsed.data.signatory_role,
      accepted_by: user.id,
      accepted_email: user.email,
    })
    .select(WIN_FEE_SELECT)
    .single();

  if (error) {
    // 23505: someone in the org already agreed. The first agreement stands.
    if (error.code === "23505") {
      return NextResponse.json({ agreement: await findAgreement(orgId, id) });
    }
    return fail(error.message, 500);
  }
  return NextResponse.json({ agreement: data }, { status: 201 });
}

/** Record or correct the result. Fees come later, from each payment. */
export async function PATCH(request: NextRequest, { params }: Params) {
  if (!isWinFeeEnabled()) return fail("Not available", 404);
  const denied = await requireOrgRole("admin");
  if (denied) return denied;
  const orgId = await getRequestOrgId();
  if (!orgId) return fail("Unauthorized", 401);

  const parsed = OutcomeSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }

  const { id } = await params;
  const agreement = await findAgreement(orgId, id);
  if (!agreement) return fail("No agreement for this tender", 404);
  const locked =
    "You've recorded a payment for this contract, so the result can't be changed.";
  if (!canChangeOutcome(agreement.payments) && parsed.data.outcome !== "won")
    return fail(locked, 409);

  const { outcome } = parsed.data;
  const now = new Date().toISOString();
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("win_fee_agreements")
    .update({
      outcome,
      outcome_at: outcome === "pending" ? null : now,
      award_value:
        parsed.data.outcome === "won"
          ? (parsed.data.award_value ?? null)
          : null,
      updated_at: now,
    })
    .eq("id", agreement.id)
    .select(WIN_FEE_SELECT)
    .single();
  // 23001/23503: a payment was recorded a moment ago, which fixes the result.
  if (error?.code === "23001" || error?.code === "23503") {
    return fail(locked, 409);
  }
  if (error) return fail(error.message, 500);

  // Keep the pipeline board in step. The agreement is the record that matters,
  // so a failure here is logged rather than reported as a failed save.
  const { error: pipelineError } = await supabase
    .from("bid_pipeline")
    .update({ status: PIPELINE_STATUS[outcome], updated_at: now })
    .eq("org_id", orgId)
    .eq("opportunity_id", id);
  if (pipelineError) {
    console.error(`[win-fee] pipeline status: ${pipelineError.message}`);
  }

  return NextResponse.json({ agreement: data });
}
