import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getBidTeam } from "@/lib/bid-team-store";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, markBidStarted } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

const ChangeSchema = z.union([
  /** Who signs answers off, or null for nobody. */
  z.object({ checker: z.uuid().nullable() }),
  /** Who writes these questions, or null for anyone. */
  z.object({
    questions: z.array(z.uuid()).min(1).max(500),
    to: z.uuid().nullable(),
  }),
]);

/** Shares out a bid's questions, or sets who signs its answers off. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: opportunityId } = await params;
  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const change = parsed.data;

  const team = (await getOpportunity(opportunityId))
    ? await getBidTeam(orgId, opportunityId)
    : null;
  if (!team) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const person = "checker" in change ? change.checker : change.to;
  if (person && !team.people.some((p) => p.id === person)) {
    return NextResponse.json(
      { error: "They're no longer in your firm. Refresh the page." },
      { status: 400 },
    );
  }

  const supabase = getServiceSupabase();
  let error;
  if ("checker" in change) {
    if (!team.canChangeChecker) {
      return NextResponse.json(
        {
          error:
            "Only the person checking, an owner or an admin can change this.",
        },
        { status: 403 },
      );
    }
    // The bid may have been taken off My bids, and this is kept with it.
    await markBidStarted(opportunityId, orgId);
    ({ error } = await supabase
      .from("bid_pipeline")
      .update({ checked_by: person })
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId));
  } else {
    // updated_at stays as it is, so a colleague who is typing isn't told the
    // answer changed.
    ({ error } = await supabase
      .from("opportunity_questions")
      .update({ assigned_to: person })
      .in("id", change.questions)
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId));
  }
  if (error) {
    console.error("[bid-team]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  return NextResponse.json({ team: await getBidTeam(orgId, opportunityId) });
}
