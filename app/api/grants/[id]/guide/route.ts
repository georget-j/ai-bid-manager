import { aiErrorResponse } from "@/lib/ai-stopped";
import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { getGrant } from "@/lib/grants/data";
import { ensureApplicationGuide } from "@/lib/grants/guide";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface Params {
  params: Promise<{ id: string }>;
}

/** POST — build (or return) this grant's tailored "how to apply" guide. */
export async function POST(_req: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const grant = await getGrant(id);
  if (!grant) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const failed = "We couldn't write a guide for this grant. Please try again.";
  try {
    const guide = await ensureApplicationGuide(grant);
    return guide
      ? NextResponse.json({ guide })
      : NextResponse.json({ error: failed }, { status: 502 });
  } catch (err) {
    return aiErrorResponse(err, failed, 502);
  }
}
