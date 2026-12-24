import { NextRequest } from "next/server";
import * as z from "zod";
import { getIsOperator } from "@/lib/admin-auth";
import { getRequestOrgId } from "@/lib/org";
import { notFound } from "@/lib/posted-jobs-api";
import {
  getOwnOffer,
  getPostedJob,
  sendFile,
  type PostedJobRow,
} from "@/lib/posted-jobs-store";

interface Params {
  params: Promise<{ id: string; fileId: string }>;
}

/** Any firm while the job is open, then only firms that replied to it. */
async function maySee(job: PostedJobRow): Promise<boolean> {
  if (job.status === "live") return Boolean(await getRequestOrgId());
  if (job.status === "chosen" || job.status === "closed") {
    const orgId = await getRequestOrgId();
    if (orgId && (await getOwnOffer(job.id, orgId))) return true;
  }
  return getIsOperator();
}

/** A photo or PDF the customer added to a job they posted. */
export async function GET(_request: NextRequest, { params }: Params) {
  const { id, fileId } = await params;
  if (!z.uuid().safeParse(id).success) return notFound();
  const job = await getPostedJob(id);
  if (!job || !(await maySee(job))) return notFound();
  return (await sendFile(job, fileId)) ?? notFound();
}
