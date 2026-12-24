import { NextRequest, NextResponse } from "next/server";
import { deleteOldPostedJobs } from "@/lib/posted-jobs-store";
import { escalateOverdueReviews } from "@/lib/review-routing";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET environment variable is not configured" },
      { status: 500 },
    );
  }
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Its own errors, so neither job stops the other.
  await deleteOldPostedJobs().catch((err) =>
    console.error("[cron/posted-jobs]", err),
  );

  try {
    await escalateOverdueReviews();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[cron/escalate]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
