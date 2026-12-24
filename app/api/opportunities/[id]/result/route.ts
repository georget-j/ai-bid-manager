import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { BidResultSchema } from "@/lib/bid-results";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

const Schema = z.object({
  status: z.enum(["won", "lost"]).optional(),
  result: BidResultSchema.optional(),
});

/** Say how a bid went, or keep what the firm learned from it. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return NextResponse.json(
      { error: "That couldn't be saved. Check what you typed." },
      { status: 400 },
    );
  }
  const { data, error } = await getServiceSupabase()
    .from("bid_pipeline")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("opportunity_id", id)
    .eq("org_id", orgId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[result]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
