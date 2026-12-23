import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { countQuestions } from "@/lib/opportunity-questions";
import { getOpportunity, markBidStarted } from "@/lib/procurement/data";
import { isRoofingTender, missingPresetQuestions } from "@/lib/response-preset";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

/** Add the roofing preset's headings to this firm's response. */
export async function POST(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: opportunityId } = await params;
  const opp = await getOpportunity(opportunityId);
  if (!opp) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!isRoofingTender(opp)) {
    return NextResponse.json(
      { error: "The preset is for roofing tenders only." },
      { status: 400 },
    );
  }

  const supabase = getServiceSupabase();
  const { data: existing, error: readError } = await supabase
    .from("opportunity_questions")
    .select("question_text, question_class")
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId);
  if (readError) {
    return NextResponse.json({ error: readError.message }, { status: 500 });
  }

  const missing = missingPresetQuestions(existing ?? []);
  if (missing.length > 0) {
    const { error } = await supabase.from("opportunity_questions").insert(
      missing.map((fields) => ({
        ...fields,
        opportunity_id: opportunityId,
        org_id: orgId,
        answer_status: "unanswered",
      })),
    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  await markBidStarted(opportunityId, orgId);

  return NextResponse.json({
    added: missing.length,
    counts: countQuestions([...(existing ?? []), ...missing]),
  });
}
