import { NextRequest, NextResponse } from "next/server";
import { dateProblem, PostedJobSchema } from "@/lib/posted-jobs";
import { createPostedJob } from "@/lib/posted-jobs-store";
import { checkRateLimit } from "@/lib/rate-limit";

/** A customer posts a job. Public: they have no account. */
export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, "post_job");
  if (limited) return limited;

  const parsed = PostedJobSchema.safeParse(
    await request.json().catch(() => null),
  );
  const problem = parsed.success
    ? dateProblem(parsed.data.prices_by)
    : parsed.error.issues[0].message;
  if (!parsed.success || problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }
  try {
    return NextResponse.json({ key: await createPostedJob(parsed.data) });
  } catch (error) {
    console.error("[posted-jobs]", error);
    return NextResponse.json(
      { error: "That didn't save. Try again in a minute." },
      { status: 500 },
    );
  }
}
