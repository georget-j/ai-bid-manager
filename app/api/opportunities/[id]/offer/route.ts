import { isGuest } from "@/lib/guest";
import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { requirePlan } from "@/lib/billing";
import { getRequestOrgId } from "@/lib/org";
import { OfferSchema } from "@/lib/posted-jobs";
import { notFound, reply } from "@/lib/posted-jobs-api";
import {
  describeFirm,
  getPostedJob,
  sendOffer,
  withdrawOffer,
} from "@/lib/posted-jobs-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { getAuthUser } from "@/lib/supabase-server";

interface Params {
  params: Promise<{ id: string }>;
}

/** Sends the firm's price to a customer, or replaces the one it sent. */
export async function PUT(request: NextRequest, { params }: Params) {
  const [{ id }, orgId, user] = await Promise.all([
    params,
    getRequestOrgId(),
    getAuthUser(),
  ]);
  // A customer needs to know who they're dealing with.
  if (!orgId || !user || isGuest(user)) {
    return NextResponse.json(
      { error: "Create an account first, so the customer knows who you are." },
      { status: 401 },
    );
  }
  const limited = await checkRateLimit(request, "job_offer");
  if (limited) return limited;
  const unpaid = await requirePlan(request, orgId);
  if (unpaid) return unpaid;

  const parsed = OfferSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }
  const [job, firm] = await Promise.all([
    z.uuid().safeParse(id).success ? getPostedJob(id) : null,
    describeFirm(orgId),
  ]);
  if (!job) return notFound();
  if (!firm) {
    return NextResponse.json(
      { error: "Add your firm's name on My business first." },
      { status: 400 },
    );
  }
  return reply(() => sendOffer(job, orgId, parsed.data, firm));
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const [{ id }, orgId] = await Promise.all([params, getRequestOrgId()]);
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return reply(() => withdrawOffer(id, orgId));
}
