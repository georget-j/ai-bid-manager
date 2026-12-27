import { NextResponse } from "next/server";
import { bestForYou } from "@/lib/best-for-you";
import { getRequestOrgId } from "@/lib/org";
import { getOrgProfile } from "@/lib/procurement/data";
import { placeLabel } from "@/lib/procurement/places";

/** The first visit waits for the AI to read the jobs. */
export const maxDuration = 60;

const TOP_N = 10;

export async function GET() {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const profile = await getOrgProfile(orgId);
  if (!profile) {
    return NextResponse.json({ recommendations: [], reason: "no-profile" });
  }

  const { jobs, leftOut } = await bestForYou(orgId, profile, {
    read: true,
  });

  const recommendations = jobs.slice(0, TOP_N).map(({ opp, result }) => ({
    id: opp.id,
    title: opp.title,
    buyer_name: opp.buyer_name,
    region: placeLabel(opp),
    deadline_at: opp.deadline_at,
    value_amount: opp.value_amount,
    value_currency: opp.value_currency,
    procurement_stage: opp.procurement_stage,
    fit_score: result.fitScore,
    readiness_score: result.readinessScore,
    recommended_action: result.recommendedAction,
    reasons: result.reasons,
    risks: result.risks,
    local_only: opp.local_only || null,
    saved: false,
  }));

  // Say how many were left out and why, so nothing goes missing without a word.
  return NextResponse.json({
    recommendations,
    leftOut: { count: leftOut.length, why: [...new Set(leftOut)] },
  });
}
