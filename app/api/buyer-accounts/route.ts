import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId } from "@/lib/org";
import { getSupplierPack, saveSupplierPack } from "@/lib/supplier-pack/data";

const Schema = z.object({ key: z.url().max(500), joined: z.boolean() });

/** Remembers which buyers' sites the firm has an account on. Never a password. */
export async function PUT(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { key, joined } = parsed.data;
  try {
    // Kept with the firm's progress on supplier lists, which is by address too.
    const { list_progress } = await getSupplierPack(orgId);
    const next = { ...list_progress };
    if (joined) next[key] = "joined";
    else delete next[key];
    await saveSupplierPack(orgId, { list_progress: next });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "That didn't save." }, { status: 500 });
  }
}
