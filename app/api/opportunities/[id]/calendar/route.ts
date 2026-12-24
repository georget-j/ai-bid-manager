import { NextRequest, NextResponse } from "next/server";
import { getBidDates } from "@/lib/bid-dates-store";
import { bidCalendar } from "@/lib/calendar";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity } from "@/lib/procurement/data";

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

  const dates = await getBidDates(orgId, [id]);
  const file = bidCalendar({
    id,
    title: opp.title,
    deadline: opp.deadline_at,
    url: new URL(`/opportunities/${id}`, request.nextUrl.origin).toString(),
    dates: dates.get(id) ?? [],
  });
  return new NextResponse(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="bid-dates.ics"',
      "Cache-Control": "no-store",
    },
  });
}
