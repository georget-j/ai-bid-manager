import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getBidTeam } from "@/lib/bid-team-store";
import { hasGaps } from "@/lib/opportunity-answers";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase";

interface Params {
  params: Promise<{ id: string; qid: string }>;
}

const ChangeSchema = z.object({
  ai_draft: z.string().optional(),
  answer_status: z
    .enum(["unanswered", "drafted", "needs-review", "approved"])
    .optional(),
  /** The person checking the bid is happy with the answer as it is. */
  signed_off: z.literal(true).optional(),
  /** The person checking wants this changed first. */
  sent_back_note: z.string().trim().min(1).max(1000).optional(),
  /** The answer's updated_at when this person opened it. */
  expected_updated_at: z.string().optional(),
});

export async function PATCH(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: opportunityId, qid } = await params;

  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const body = parsed.data;

  const checking =
    body.signed_off === true || body.sent_back_note !== undefined;
  const writing =
    body.ai_draft !== undefined || body.answer_status !== undefined;
  if (checking === writing || (body.signed_off && body.sent_back_note)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const team =
    checking || body.answer_status === "approved"
      ? await getBidTeam(orgId, opportunityId)
      : null;
  const isChecker = Boolean(team?.checker) && team?.checker === team?.me;
  if (checking && !isChecker) {
    return NextResponse.json(
      { error: "Someone else checks the answers on this bid now." },
      { status: 403 },
    );
  }

  const supabase = getServiceSupabase();

  let writer: string | null = null;
  if (body.answer_status === "approved") {
    const { data: current } = await supabase
      .from("opportunity_questions")
      .select("ai_draft, assigned_to")
      .eq("id", qid)
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .maybeSingle();
    const text = body.ai_draft ?? current?.ai_draft;
    writer = current?.assigned_to ?? null;
    if (!text?.trim()) {
      return NextResponse.json(
        { error: "Write an answer before approving it." },
        { status: 400 },
      );
    }
    if (hasGaps(text)) {
      return NextResponse.json(
        { error: "Fill in the parts marked [ADD: …] before approving this." },
        { status: 400 },
      );
    }
  }

  const update: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (body.ai_draft !== undefined) update.ai_draft = body.ai_draft;
  if (body.answer_status !== undefined)
    update.answer_status = body.answer_status;
  const signOff = {
    signed_off_by: team?.me,
    signed_off_at: new Date().toISOString(),
  };
  if (body.answer_status === "approved") {
    update.sent_back_note = null;
    // Whoever finishes an answer nobody was given gets it back if it's sent back.
    if (team && !writer) update.assigned_to = team.me;
    // Nobody checks the checker's own work.
    if (isChecker) Object.assign(update, signOff);
  }
  if (body.signed_off) {
    // The words haven't changed, so neither does the version.
    delete update.updated_at;
    Object.assign(update, signOff);
  }
  if (body.sent_back_note) {
    update.answer_status = "drafted";
    update.sent_back_note = body.sent_back_note;
  }

  let save = supabase
    .from("opportunity_questions")
    .update(update)
    .eq("id", qid)
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId);
  // Checked in the same statement as the write, so two saves at once can't both
  // pass.
  if (body.expected_updated_at) {
    save = save.eq("updated_at", body.expected_updated_at);
  }
  // Only a finished answer can be signed off or sent back.
  if (checking) save = save.eq("answer_status", "approved");
  const { data, error } = await save.select().maybeSingle();

  if (error) {
    console.error("[answers]", error.message);
    return NextResponse.json(
      { error: "We couldn't save that. Please try again." },
      { status: 500 },
    );
  }
  if (!data) {
    const { data: current } = await supabase
      .from("opportunity_questions")
      .select()
      .eq("id", qid)
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .maybeSingle();
    if (current && body.expected_updated_at) {
      return NextResponse.json(
        {
          error: "Someone else changed this answer while you had it open.",
          conflict: current,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ question: data });
}
