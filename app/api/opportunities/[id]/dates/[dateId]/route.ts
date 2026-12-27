import { NextRequest, NextResponse } from "next/server";
import { DateChangeSchema } from "@/lib/bid-date-form";
import { DATE_COLUMNS, jobOrderWith } from "@/lib/bid-dates-store";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string; dateId: string }>;
}

const FAILED = { error: "That didn't save. Try again." };

/** Tick a date off, or change it. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, dateId } = await params;
  const parsed = DateChangeSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Pick a date." }, { status: 400 });
  }
  const { done, ...fields } = parsed.data;
  if (fields.on_date) {
    const order = await jobOrderWith(orgId, id, [{ ...fields, id: dateId }]);
    if (order) return NextResponse.json({ error: order }, { status: 400 });
  }
  const now = new Date().toISOString();
  // Ticking it off isn't a change to the date, so the tender can still update it.
  const changed = Object.keys(fields).length > 0;
  const { data, error } = await getServiceSupabase()
    .from("bid_dates")
    .update({
      ...fields,
      ...(changed && { edited: true }),
      ...(done !== undefined && { done_at: done ? now : null }),
      updated_at: now,
    })
    .eq("id", dateId)
    .eq("opportunity_id", id)
    .eq("org_id", orgId)
    .select(DATE_COLUMNS)
    .maybeSingle();
  if (error) {
    console.error("[dates]", error.message);
    return NextResponse.json(FAILED, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ date: data });
}

/** Take a date off. It is only hidden, or reading the tender would bring it back. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, dateId } = await params;
  const { error } = await getServiceSupabase()
    .from("bid_dates")
    .update({ hidden: true, updated_at: new Date().toISOString() })
    .eq("id", dateId)
    .eq("opportunity_id", id)
    .eq("org_id", orgId);
  if (error) {
    console.error("[dates]", error.message);
    return NextResponse.json(FAILED, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
