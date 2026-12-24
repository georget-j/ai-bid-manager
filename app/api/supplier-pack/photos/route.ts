import { NextRequest, NextResponse } from "next/server";
import { PhotoRefused, savePhoto } from "@/lib/job-photos";
import { getRequestOrgId } from "@/lib/org";

/** Stores one photo. The page then saves its id on the job. */
export async function POST(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    return NextResponse.json(await savePhoto(orgId, bytes));
  } catch (error) {
    if (error instanceof PhotoRefused) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error(error);
    return NextResponse.json(
      { error: "That photo didn’t save. Try again in a minute." },
      { status: 500 },
    );
  }
}
