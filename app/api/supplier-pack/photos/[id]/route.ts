import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getPhoto } from "@/lib/job-photos";
import { getRequestOrgId } from "@/lib/org";

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const id = z.uuid().safeParse((await params).id);
  const photo = id.success ? await getPhoto(orgId, id.data) : null;
  if (!photo) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(photo), {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      // A photo never changes under its id.
      "Cache-Control": "private, max-age=86400",
    },
  });
}
