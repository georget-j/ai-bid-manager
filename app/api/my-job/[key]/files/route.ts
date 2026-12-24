import { NextRequest } from "next/server";
import { notFound, reply } from "@/lib/posted-jobs-api";
import { addFile, getJobByKey } from "@/lib/posted-jobs-store";
import { checkRateLimit } from "@/lib/rate-limit";

interface Params {
  params: Promise<{ key: string }>;
}

/** Adds one photo or PDF. The body is the file, and ?name= is what it's called. */
export async function POST(request: NextRequest, { params }: Params) {
  const limited = await checkRateLimit(request, "post_job_file");
  if (limited) return limited;
  const job = await getJobByKey((await params).key);
  if (!job) return notFound();
  const name = request.nextUrl.searchParams.get("name") ?? "";
  const bytes = new Uint8Array(await request.arrayBuffer());
  return reply(() => addFile(job, name, bytes));
}
