import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, markBidStarted } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";
import { MAX_SHOWN_JOBS } from "@/lib/supplier-pack/types";

interface Params {
  params: Promise<{ id: string }>;
}

const ShownSchema = z.object({
  jobs: z.array(z.string().max(64)).max(MAX_SHOWN_JOBS),
});

/** Which past jobs this bid shows the buyer. */
export async function PUT(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const parsed = ShownSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Pick up to ${MAX_SHOWN_JOBS} jobs.` },
      { status: 400 },
    );
  }
  if (!(await getOpportunity(id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await markBidStarted(id, orgId);
  const { error } = await getServiceSupabase()
    .from("bid_pipeline")
    .update({ shown_jobs: parsed.data.jobs })
    .eq("opportunity_id", id)
    .eq("org_id", orgId);
  if (error) {
    console.error("[shown-jobs]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
