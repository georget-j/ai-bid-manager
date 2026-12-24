import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { OwnJobSchema, toOwnJobRow } from "@/lib/own-jobs";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Params {
  params: Promise<{ id: string }>;
}

/** Only ever touches a job this firm added. A public notice never matches. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = OwnJobSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }
  const { id } = await params;
  const { data, error } = await getServiceSupabase()
    .from("opportunities")
    .update({
      ...toOwnJobRow(parsed.data),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("added_by_org_id", orgId)
    .select("id");
  return result(data, error);
}

/** Deletes the job, with its answers and its place on My bids. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const { data, error } = await getServiceSupabase()
    .from("opportunities")
    .delete()
    .eq("id", id)
    .eq("added_by_org_id", orgId)
    .select("id");
  return result(data, error);
}

function result(
  data: Array<{ id: string }> | null,
  error: { message: string } | null,
) {
  if (error) {
    console.error("[own-jobs]", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  if (!data?.length) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ id: data[0].id });
}
