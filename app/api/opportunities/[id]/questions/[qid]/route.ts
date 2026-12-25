import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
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

  if (body.ai_draft === undefined && body.answer_status === undefined) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const supabase = getServiceSupabase();

  if (body.answer_status === "approved") {
    let text = body.ai_draft;
    if (text === undefined) {
      const { data: current } = await supabase
        .from("opportunity_questions")
        .select("ai_draft")
        .eq("id", qid)
        .eq("opportunity_id", opportunityId)
        .eq("org_id", orgId)
        .maybeSingle();
      text = current?.ai_draft ?? "";
    }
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
