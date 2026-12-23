import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { getRequestOrgId } from "@/lib/org";
import { DOCUMENTS } from "@/lib/supplier-pack/checklist";
import { saveSupplierPack } from "@/lib/supplier-pack/data";
import { POLICIES, PRACTICE_IDS } from "@/lib/supplier-pack/policies";

const text = (max: number) => z.string().trim().max(max);
const ids = (known: Iterable<string>) => {
  const allowed = new Set(known);
  return z
    .array(z.string())
    .transform((v) => [...new Set(v.filter((id) => allowed.has(id)))]);
};

// Every field is optional: the page saves one change at a time.
const PackSchema = z
  .object({
    brand_colour: z
      .string()
      .regex(/^#[0-9a-f]{6}$/)
      .nullable(),
    responsible_person: text(120).nullable(),
    responsible_role: text(120).nullable(),
    practices: ids(PRACTICE_IDS),
    own_policies: ids(POLICIES.map((p) => p.id)),
    documents_ready: ids(DOCUMENTS.map((d) => d.id)),
    past_jobs: z
      .array(
        z.object({
          client: text(200).min(1),
          work: text(300).min(1),
          value: text(60).optional(),
          finished: text(60).optional(),
          contact_name: text(120).optional(),
          contact_details: text(200).optional(),
        }),
      )
      .max(10),
    reportable_accidents: z.number().int().min(0).max(999).nullable(),
    enforcement_action: z.boolean().nullable(),
    list_progress: z.record(
      z.string().url().max(500),
      z.enum(["applied", "joined"]),
    ),
  })
  .partial()
  .strict();

export async function PATCH(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = PackSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "That couldn’t be saved. Check what you typed." },
      { status: 400 },
    );
  }
  try {
    await saveSupplierPack(orgId, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "That didn’t save. Try again in a minute." },
      { status: 500 },
    );
  }
}
