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
  type PastJob,
} from "@/lib/supplier-pack/types";

const text = (max: number) => z.string().trim().max(max);
const PastJobSchema = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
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
});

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
    // One job at a time, so a page left open elsewhere can't undo other jobs.
    past_job: PastJobSchema,
    remove_past_job: z.string().max(64),
    reportable_accidents: z.number().int().min(0).max(999).nullable(),
    enforcement_action: z.boolean().nullable(),
    list_progress: z.record(
      z.string().url().max(500),
      z.enum(["applied", "joined"]),
    ),
  })
  .partial()
  .strict();

/** Replaces the job with the same id, or adds it at the end. */
function putJob(jobs: PastJob[], job: PastJob): PastJob[] {
  return jobs.some((j) => j.id === job.id)
    ? jobs.map((j) => (j.id === job.id ? job : j))
    : [...jobs, job];
}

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
    const { past_job, remove_past_job, ...fields } = parsed.data;
    if (!past_job && !remove_past_job) {
      await saveSupplierPack(orgId, fields);
      return NextResponse.json({ ok: true });
    }
    const before = (await getSupplierPack(orgId)).past_jobs;
    const kept = before.filter((job) => job.id !== remove_past_job);
    const past_jobs = past_job ? putJob(kept, past_job) : kept;
    if (past_jobs.length > MAX_JOBS) {
      return NextResponse.json(
        {
          error: `You have ${MAX_JOBS} past jobs, the most we keep. Remove one first.`,
        },
        { status: 400 },
      );
    }
    await saveSupplierPack(orgId, { ...fields, past_jobs });
    await deleteDroppedPhotos(orgId, before, past_jobs);
    return NextResponse.json({ ok: true, past_jobs });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "That didn’t save. Try again in a minute." },
      { status: 500 },
    );
  }
}
