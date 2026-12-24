import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { deleteDroppedPhotos } from "@/lib/job-photos";
import { getRequestOrgId } from "@/lib/org";
import { DOCUMENTS } from "@/lib/supplier-pack/checklist";
import { getSupplierPack, saveSupplierPack } from "@/lib/supplier-pack/data";
import { POLICIES, PRACTICE_IDS } from "@/lib/supplier-pack/policies";
import {
  LISTINGS,
  MAX_JOB_PHOTOS,
  MAX_JOBS,
  PHOTO_STAGES,
} from "@/lib/supplier-pack/types";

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
          id: z
            .string()
            .regex(/^[\w-]{1,64}$/)
            .optional(),
          client: text(200).min(1),
          work: text(300).min(1),
          value: text(60).optional(),
          finished: text(60).optional(),
          building: text(200).optional(),
          roof: text(300).optional(),
          listing: z.enum(LISTINGS).optional(),
          architect: text(200).optional(),
          problem: text(1000).optional(),
          quote: text(600).optional(),
          quote_by: text(150).optional(),
          photos: z
            .array(
              z.object({
                id: z.uuid(),
                stage: z.enum(PHOTO_STAGES),
                width: z.number().int().positive(),
                height: z.number().int().positive(),
              }),
            )
            .max(MAX_JOB_PHOTOS)
            .optional(),
          contact_name: text(120).optional(),
          contact_details: text(200).optional(),
        }),
      )
      .max(MAX_JOBS),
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
    const jobs = parsed.data.past_jobs;
    const before = jobs ? (await getSupplierPack(orgId)).past_jobs : [];
    await saveSupplierPack(orgId, parsed.data);
    if (jobs) await deleteDroppedPhotos(orgId, before, jobs);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "That didn’t save. Try again in a minute." },
      { status: 500 },
    );
  }
}
