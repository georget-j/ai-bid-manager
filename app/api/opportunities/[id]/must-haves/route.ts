import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { settleMustHaves } from "@/lib/must-haves-store";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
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
    return NextResponse.json(await settleMustHaves(orgId, id));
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
    return NextResponse.json(await settleMustHaves(orgId, id));
  } catch (err) {
    console.error("[must-haves]", err);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
}
