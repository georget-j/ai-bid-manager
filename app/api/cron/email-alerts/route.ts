import { NextRequest, NextResponse } from "next/server";
import { sendDailyAlerts } from "@/lib/email-alerts/daily";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The morning email about new roofing tenders. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET environment variable is not configured" },
      { status: 500 },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await sendDailyAlerts();
    console.log("[cron/email-alerts]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (err) {
    console.error("[cron/email-alerts]", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
