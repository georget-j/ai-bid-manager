import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { notFound, reply } from "@/lib/posted-jobs-api";
import {
  addAWeek,
  chooseFirm,
  closeJob,
  deletePostedJob,
  getJobByKey,
  shareDetails,
} from "@/lib/posted-jobs-store";

// The secret in the address stands in for signing in.
interface Params {
  params: Promise<{ key: string }>;
}

const ChangeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("share"), offer: z.uuid() }),
  z.object({ action: z.literal("choose"), offer: z.uuid() }),
  z.object({ action: z.literal("add-a-week") }),
  z.object({ action: z.literal("close") }),
]);

export async function PATCH(request: NextRequest, { params }: Params) {
  const job = await getJobByKey((await params).key);
  if (!job) return notFound();
  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const change = parsed.data;
  return reply(() => {
    switch (change.action) {
      case "share":
        return shareDetails(job, change.offer);
      case "choose":
        return chooseFirm(job, change.offer);
      case "add-a-week":
        return addAWeek(job);
      case "close":
        return closeJob(job);
    }
  });
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const job = await getJobByKey((await params).key);
  if (!job) return notFound();
  return reply(() => deletePostedJob(job));
}
