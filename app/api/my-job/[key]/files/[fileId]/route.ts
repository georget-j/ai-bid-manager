import { NextRequest } from "next/server";
import { notFound } from "@/lib/posted-jobs-api";
import { getJobByKey, sendFile } from "@/lib/posted-jobs-store";

interface Params {
  params: Promise<{ key: string; fileId: string }>;
}

export async function GET(_request: NextRequest, { params }: Params) {
  const { key, fileId } = await params;
  const job = await getJobByKey(key);
  return (job && (await sendFile(job, fileId))) ?? notFound();
}
