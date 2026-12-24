import { NextRequest, NextResponse } from "next/server";
import { datesOnceWon, isJobDate } from "@/lib/bid-dates";
import { getBidDates } from "@/lib/bid-dates-store";
import { bidCalendar } from "@/lib/calendar";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

/**
 * The bid's dates as a calendar file. Free, unlike the other downloads: it only
 * reminds the firm to turn up.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const opp = await getOpportunity(id);
  if (!opp) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [dates, bid] = await Promise.all([
    getBidDates(orgId, [id]),
    getServiceSupabase()
      .from("bid_pipeline")
      .select("status")
      .eq("opportunity_id", id)
      .eq("org_id", orgId)
      .maybeSingle(),
  ]);
  const won = bid.data?.status === "won";
  const all = dates.get(id) ?? [];
  const file = bidCalendar({
    id,
    title: opp.title,
    // A job can be won before its deadline, and then there's nothing to send.
    deadline: won ? null : opp.deadline_at,
    url: new URL(`/opportunities/${id}`, request.nextUrl.origin).toString(),
    dates: won ? datesOnceWon(all) : all.filter((d) => !isJobDate(d)),
  });
  return new NextResponse(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="bid-dates.ics"',
      "Cache-Control": "no-store",
    },
  });
}
