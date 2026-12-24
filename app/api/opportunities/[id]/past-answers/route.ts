import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId } from "@/lib/org";
import {
  getPastAnswers,
  matchPastAnswers,
  type PastAnswer,
} from "@/lib/past-answers";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

/** Finished answers from other bids that fit this one's open questions. */
export async function GET(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const supabase = getServiceSupabase();
  try {
    const [questions, bid, past] = await Promise.all([
      supabase
        .from("opportunity_questions")
        .select("id, question_text")
        .eq("opportunity_id", id)
        .eq("org_id", orgId)
        .eq("question_class", "question")
        .neq("answer_status", "approved"),
      supabase
        .from("bid_pipeline")
        .select("client_id")
        .eq("opportunity_id", id)
        .eq("org_id", orgId)
        .maybeSingle(),
      getPastAnswers(orgId, id),
    ]);
    if (questions.error) throw new Error(questions.error.message);
    const open = bid.data?.client_id ? [] : (questions.data ?? []);
    const matchesFor = await matchPastAnswers(
      open.map((q) => q.question_text),
      past,
    );
    const matches: Record<string, PastAnswer[]> = {};
    for (const q of open) {
      const found = matchesFor(q.question_text);
      if (found.length > 0) matches[q.id] = found;
    }
    return NextResponse.json({ matches });
  } catch (error) {
    console.error("[past-answers]", error);
    return NextResponse.json(
      { error: "We couldn't look up your past answers." },
      { status: 500 },
    );
  }
}

const StopSchema = z.object({ stop: z.uuid() });

/** Stop suggesting one answer. It stays on the bid it was written for. */
export async function POST(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = StopSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  // updated_at stays: it guards the written answer, which hasn't changed.
  const { error } = await getServiceSupabase()
    .from("opportunity_questions")
    .update({ suggest_again: false })
    .eq("id", parsed.data.stop)
    .eq("org_id", orgId);
  if (error) {
    console.error("[past-answers]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
