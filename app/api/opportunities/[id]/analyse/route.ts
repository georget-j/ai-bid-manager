import { NextRequest, NextResponse } from "next/server";
import { fitFor } from "@/lib/job-fit-store";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";
import {
  scoreOpportunity,
  scoringResultToMatchRow,
} from "@/lib/procurement/scoring";

export const maxDuration = 60;

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(_request: NextRequest, { params }: Params) {
  const { id } = await params;

  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const [opp, profile] = await Promise.all([
    getOpportunity(id),
    getOrgProfile(orgId),
  ]);

  if (!opp) {
    return NextResponse.json(
      { error: "Opportunity not found" },
      { status: 404 },
    );
  }

  if (!profile) {
    return NextResponse.json(
      {
        error: "No organisation profile found. Set up your profile first.",
        profileRequired: true,
      },
      { status: 422 },
    );
  }

  const result = scoreOpportunity(
    opp,
    profile,
    await fitFor(orgId, profile, opp),
  );
  const matchRow = scoringResultToMatchRow(result, id, orgId);

  const supabase = getServiceSupabase();

  // Persist to opportunity_matches (existing)
  await supabase
    .from("opportunity_matches")
    .upsert(
      { ...matchRow, created_at: new Date().toISOString() },
      { onConflict: "opportunity_id,org_id" },
    );

  // Also persist to bid_pipeline row if one exists, so scores are
  // visible on the pipeline page without re-running analysis
  await supabase
    .from("bid_pipeline")
    .update({
      fit_score: result.fitScore,
      readiness_score: result.readinessScore,
      recommended_action: result.recommendedAction,
      score_reasons: result.reasons ?? [],
      score_risks: result.risks ?? [],
      scored_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("opportunity_id", id)
    .eq("org_id", orgId);

  return NextResponse.json(result);
}
