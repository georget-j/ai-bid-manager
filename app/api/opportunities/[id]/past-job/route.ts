import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";
import { getSupplierPack, saveSupplierPack } from "@/lib/supplier-pack/data";
import { MAX_JOBS } from "@/lib/supplier-pack/types";

interface Params {
  params: Promise<{ id: string }>;
}

const text = (max: number) => z.string().trim().max(max);

const Schema = z.object({
  work: text(300).min(1),
  client: text(200).min(1),
  value: text(60),
  finished: text(60),
});

/**
 * Add a job the firm won to its past jobs. It keeps the tender's id, so adding it
 * twice does nothing.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Say what the work was and who it was for." },
      { status: 400 },
    );
  }
  try {
    const { data: bid, error } = await getServiceSupabase()
      .from("bid_pipeline")
      .select("status, client_id")
      .eq("opportunity_id", id)
      .eq("org_id", orgId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    // A bid written for a client was the client's job, not this firm's.
    if (bid?.status !== "won" || bid.client_id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const { past_jobs } = await getSupplierPack(orgId);
    if (past_jobs.some((job) => job.id === id)) {
      return NextResponse.json({ ok: true });
    }
    if (past_jobs.length >= MAX_JOBS) {
      return NextResponse.json(
        {
          error: `You have ${MAX_JOBS} past jobs, the most we keep. Remove one first.`,
        },
        { status: 400 },
      );
    }
    const { work, client, value, finished } = parsed.data;
    await saveSupplierPack(orgId, {
      past_jobs: [
        ...past_jobs,
        {
          id,
          work,
          client,
          ...(value && { value }),
          ...(finished && { finished }),
        },
      ],
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[past-job]", err);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
}
