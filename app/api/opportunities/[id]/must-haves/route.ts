import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { ukDay } from "@/lib/bid-dates";
import { checkMustHaves, type MustHaveRow } from "@/lib/must-haves";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

async function check(orgId: string, opportunityId: string) {
  const supabase = getServiceSupabase();
  const [opp, profile, rows, bid] = await Promise.all([
    getOpportunity(opportunityId),
    getOrgProfile(orgId),
    supabase
      .from("opportunity_questions")
      .select("id, must_haves, must_answers")
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .order("sort_order", { ascending: true, nullsFirst: false }),
    supabase
      .from("bid_pipeline")
      .select("id, status, client_id")
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .maybeSingle(),
  ]);
  if (rows.error) throw new Error(rows.error.message);
  return {
    // A bid written for a client isn't about this firm's own cover.
    items: bid.data?.client_id
      ? null
      : checkMustHaves((rows.data ?? []) as MustHaveRow[], profile, {
          today: ukDay(),
          deadline: opp?.deadline_at ?? null,
        }),
    bid: bid.data ? { id: bid.data.id, status: bid.data.status } : null,
  };
}

const FAILED = { error: "We couldn't check the must-haves. Try again." };

/** What the tender says the firm must have, against what the firm has. */
export async function GET(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  try {
    return NextResponse.json(await check(orgId, id));
  } catch (err) {
    console.error("[must-haves]", err);
    return NextResponse.json(FAILED, { status: 500 });
  }
}

const AnswerSchema = z.object({
  question_id: z.string(),
  key: z.string().max(500),
  answer: z.enum(["yes", "no"]).nullable(),
});

/** Keep the firm's own yes or no. A null takes it back. */
export async function POST(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const parsed = AnswerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { question_id, key, answer } = parsed.data;
  const supabase = getServiceSupabase();
  try {
    const { data: row, error } = await supabase
      .from("opportunity_questions")
      .select("must_answers")
      .eq("id", question_id)
      .eq("opportunity_id", id)
      .eq("org_id", orgId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const answers = { ...(row.must_answers as Record<string, string> | null) };
    if (answer) answers[key] = answer;
    else delete answers[key];
    // updated_at stays: it guards the written answer, which hasn't changed.
    const { error: saveError } = await supabase
      .from("opportunity_questions")
      .update({ must_answers: answers })
      .eq("id", question_id)
      .eq("org_id", orgId);
    if (saveError) throw new Error(saveError.message);
    return NextResponse.json(await check(orgId, id));
  } catch (err) {
    console.error("[must-haves]", err);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
}
