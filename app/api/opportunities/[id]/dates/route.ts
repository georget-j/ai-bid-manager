import { NextRequest, NextResponse } from "next/server";
import { DATE_COLUMNS, getBidDates, jobOrderWith } from "@/lib/bid-dates-store";
import { KIND_LABELS } from "@/lib/bid-dates";
import { dateProblem, DateSchema, DatesSchema } from "@/lib/bid-date-form";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  try {
    const dates = await getBidDates(orgId, [id]);
    return NextResponse.json({ dates: dates.get(id) ?? [] });
  } catch (err) {
    console.error("[dates]", err);
    return NextResponse.json(
      { error: "We couldn't load the dates." },
      { status: 500 },
    );
  }
}

/** Add a date the firm typed in. */
export async function POST(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!(await getOpportunity(id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const parsed = DateSchema.safeParse(await request.json().catch(() => null));
  const problem = parsed.success ? dateProblem(parsed.data) : "Pick a date.";
  if (!parsed.success || problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }
  const order = await jobOrderWith(orgId, id, [parsed.data]);
  if (order) return NextResponse.json({ error: order }, { status: 400 });
  const { label, ...fields } = parsed.data;
  const { data, error } = await getServiceSupabase()
    .from("bid_dates")
    .insert({
      ...fields,
      label: label || KIND_LABELS[fields.kind],
      org_id: orgId,
      opportunity_id: id,
    })
    .select(DATE_COLUMNS)
    .single();
  if (error) {
    console.error("[dates]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  return NextResponse.json({ date: data });
}

/** Add several at once: the key dates on a job the firm has won. */
export async function PUT(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!(await getOpportunity(id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const parsed = DatesSchema.safeParse(await request.json().catch(() => null));
  const problem = parsed.success
    ? parsed.data.dates.map(dateProblem).find(Boolean)
    : "Check the dates.";
  if (!parsed.success || problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }
  const order = await jobOrderWith(orgId, id, parsed.data.dates);
  if (order) return NextResponse.json({ error: order }, { status: 400 });
  const { data, error } = await getServiceSupabase()
    .from("bid_dates")
    .insert(
      // Every row needs the same fields, or the missing ones are saved as null.
      parsed.data.dates.map((d) => ({
        kind: d.kind,
        label: d.label || KIND_LABELS[d.kind],
        on_date: d.on_date,
        at_time: d.at_time ?? null,
        amount: d.amount ?? null,
        org_id: orgId,
        opportunity_id: id,
      })),
    )
    .select(DATE_COLUMNS);
  if (error) {
    console.error("[dates]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  return NextResponse.json({ dates: data });
}
