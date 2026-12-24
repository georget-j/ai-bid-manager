import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { requireOperator } from "@/lib/admin-auth";
import { notFound, reply } from "@/lib/posted-jobs-api";
import { approveJob, getPostedJob, refuseJob } from "@/lib/posted-jobs-store";

interface Params {
  params: Promise<{ id: string }>;
}

const DecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }),
  z.object({
    decision: z.literal("refuse"),
    reason: z.string().trim().min(5, "Say why, for the customer.").max(500),
  }),
]);

/** Shows a posted job to roofers, or turns it down. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const denied = await requireOperator();
  if (denied) return denied;
  const { id } = await params;
  const job = z.uuid().safeParse(id).success ? await getPostedJob(id) : null;
  if (!job) return notFound();
  const parsed = DecisionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }
  const answer = parsed.data;
  return reply(() =>
    answer.decision === "approve"
      ? approveJob(job)
      : refuseJob(job, answer.reason),
  );
}
