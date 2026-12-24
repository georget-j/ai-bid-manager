import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity } from "@/lib/procurement/data";
import { checkRateLimit } from "@/lib/rate-limit";
import { createUploadLink } from "@/lib/tender-docs";

interface Params {
  params: Promise<{ id: string }>;
}

/** Lets the page put one file too big for a request straight into storage. */
export async function POST(request: NextRequest, { params }: Params) {
  const limited = await checkRateLimit(request, "tender_upload_link");
  if (limited) return limited;

  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!(await getOpportunity(id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const link = await createUploadLink(orgId, id);
  return link
    ? NextResponse.json(link)
    : NextResponse.json({ error: "Try again in a minute." }, { status: 502 });
}
