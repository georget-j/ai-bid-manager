// Reading and saving jobs customers post. Server only. A customer has no account:
// the secret in their link is what lets them in, and only its hash is stored.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { normaliseInsurance } from "@/lib/procurement/types";
import { getOrgProfile } from "@/lib/procurement/data";
import { jpegSize, MAX_PHOTO_BYTES } from "@/lib/job-photos";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { getServiceSupabase } from "@/lib/supabase-service";
import {
  closesAt,
  isOver,
  isSealed,
  MAX_FILES,
  MAX_PDF_BYTES,
  POSTED_JOB_SOURCE,
  toPublicRow,
  type JobFile,
  type Offer,
  type OfferFirm,
  type PostedJob,
} from "@/lib/posted-jobs";

export interface PostedJobRow {
  id: string;
  status: "checking" | "live" | "refused" | "chosen" | "closed";
  job: PostedJob;
  prices_by: string;
  files: JobFile[];
  refused_reason: string | null;
  created_at: string;
}

export interface OfferRow {
  id: string;
  job_id: string;
  org_id: string;
  offer: Offer;
  firm: OfferFirm;
  shared_at: string | null;
  chosen_at: string | null;
  updated_at: string;
}

const JOB_COLUMNS =
  "id, status, job, prices_by, files, refused_reason, created_at";
const OFFER_COLUMNS =
  "id, job_id, org_id, offer, firm, shared_at, chosen_at, updated_at";

const jobs = () => getServiceSupabase().from("posted_jobs");
const offers = () => getServiceSupabase().from("job_offers");
const bucket = () => getServiceSupabase().storage.from("posted-job-files");
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const stamp = () => new Date().toISOString();

function check(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

/** Something the person can put right, worded for them. */
export class NotAllowed extends Error {}

// ── The customer ──────────────────────────────────────────────────────────────

export async function createPostedJob(job: PostedJob): Promise<string> {
  const key = randomBytes(24).toString("base64url");
  const { error } = await jobs().insert({
    key_hash: hash(key),
    job,
    prices_by: closesAt(job.prices_by),
  });
  check("Could not save the job", error);
  return key;
}

export async function getJobByKey(key: string): Promise<PostedJobRow | null> {
  const { data, error } = await jobs()
    .select(JOB_COLUMNS)
    .eq("key_hash", hash(key))
    .maybeSingle();
  check("Could not read the job", error);
  return data as PostedJobRow | null;
}

export async function getOffers(jobId: string): Promise<OfferRow[]> {
  const { data, error } = await offers()
    .select(OFFER_COLUMNS)
    .eq("job_id", jobId)
    .order("created_at", { ascending: true });
  check("Could not read the prices", error);
  return (data ?? []) as OfferRow[];
}

/** Gives one firm the customer's name, address and contact details. */
export async function shareDetails(
  job: PostedJobRow,
  offerId: string,
): Promise<void> {
  if (job.status !== "live") throw new NotAllowed("This job is closed.");
  const { error } = await offers()
    .update({ shared_at: stamp() })
    .eq("id", offerId)
    .eq("job_id", job.id)
    .is("shared_at", null);
  check("Could not share", error);
}

/** Picks the firm, closes the job and tells the other firms' My bids. */
export async function chooseFirm(
  job: PostedJobRow,
  offerId: string,
): Promise<void> {
  if (isSealed(job.job.kind) && !isOver(job.prices_by)) {
    throw new NotAllowed("You can choose once the date for prices has passed.");
  }
  const all = await getOffers(job.id);
  const picked = all.find((o) => o.id === offerId);
  if (!picked) throw new NotAllowed("That firm has withdrawn.");
  await finish(job, "chosen");
  const now = stamp();
  const { error } = await offers()
    .update({ chosen_at: now, shared_at: picked.shared_at ?? now })
    .eq("id", offerId);
  check("Could not choose the firm", error);
  await setBids(job.id, [picked.org_id], "won");
  await setBids(
    job.id,
    all.filter((o) => o !== picked).map((o) => o.org_id),
    "lost",
  );
}

export async function closeJob(job: PostedJobRow): Promise<void> {
  await finish(job, "closed");
}

async function finish(
  job: PostedJobRow,
  status: "chosen" | "closed",
): Promise<void> {
  // Only one of two clicks gets through.
  const { data, error } = await jobs()
    .update({ status, updated_at: stamp() })
    .eq("id", job.id)
    .in("status", ["checking", "live"])
    .select("id");
  check("Could not close the job", error);
  if (!data?.length) throw new NotAllowed("This job is already closed.");
  await updatePublicRow(job.id, {
    status: status === "chosen" ? "awarded" : "closed",
  });
}

const WEEK_MS = 7 * 86_400_000;

/** A week after the date given, or after today if that has gone. */
const weekAfter = (date: string) =>
  new Date(Math.max(Date.now(), Date.parse(date)) + WEEK_MS).toISOString();

export async function addAWeek(job: PostedJobRow): Promise<void> {
  if (job.status !== "live") throw new NotAllowed("This job is closed.");
  if (isSealed(job.job.kind) && isOver(job.prices_by)) {
    const seen = (await getOffers(job.id)).some((o) => o.offer.type === "price");
    if (seen) {
      throw new NotAllowed(
        "You can see the prices now, so roofers can't be given longer.",
      );
    }
  }
  const prices_by = weekAfter(job.prices_by);
  const { error } = await jobs().update({ prices_by }).eq("id", job.id);
  check("Could not move the date", error);
  await updatePublicRow(job.id, { deadline_at: prices_by });
}

/**
 * Deletes everything the customer typed and every file. The public row stays with
 * nothing in it, because roofers' own bids and safety plans hang off it.
 */
export async function deletePostedJob(
  job: Pick<PostedJobRow, "id" | "files">,
): Promise<void> {
  if (job.files.length > 0) {
    const { error } = await bucket().remove(
      job.files.map((f) => pathOf(job.id, f)),
    );
    check("Could not delete the files", error);
  }
  await updatePublicRow(job.id, {
    title: "A job the customer has deleted",
    description: null,
    buyer_name: null,
    region: null,
    status: "closed",
  });
  const { error } = await jobs().delete().eq("id", job.id);
  check("Could not delete the job", error);
}

async function updatePublicRow(
  id: string,
  change: Record<string, unknown>,
): Promise<void> {
  const { error } = await getServiceSupabase()
    .from("opportunities")
    .update({ ...change, updated_at: stamp() })
    .eq("id", id)
    .eq("source_name", POSTED_JOB_SOURCE);
  check("Could not update the listing", error);
}

/** Kept for a year, as the form says. Refused ones go after a month. */
export async function deleteOldPostedJobs(): Promise<void> {
  const ago = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString();
  const [old, refused] = await Promise.all([
    jobs().select("id, files").lt("created_at", ago(365)).limit(200),
    jobs()
      .select("id, files")
      .eq("status", "refused")
      .lt("created_at", ago(30))
      .limit(200),
  ]);
  check("Could not list old jobs", old.error ?? refused.error);
  const found = new Map(
    [...(old.data ?? []), ...(refused.data ?? [])].map((j) => [j.id, j]),
  );
  for (const job of found.values()) await deletePostedJob(job);
}

// ── Files ─────────────────────────────────────────────────────────────────────

const pathOf = (jobId: string, file: Pick<JobFile, "id" | "kind">) =>
  `${jobId}/${file.id}.${file.kind === "pdf" ? "pdf" : "jpg"}`;

/** Before the check only, so nobody can swap a file on a job that was approved. */
export async function addFile(
  job: PostedJobRow,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  if (job.status !== "checking") {
    throw new NotAllowed("Files can't be added once a job has been checked.");
  }
  if (job.files.length >= MAX_FILES) {
    throw new NotAllowed(`You can add up to ${MAX_FILES} files.`);
  }
  const isPdf =
    bytes.length <= MAX_PDF_BYTES &&
    new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-";
  if (!isPdf && !(bytes.length <= MAX_PHOTO_BYTES && jpegSize(bytes))) {
    throw new NotAllowed("Use photos, or PDFs under 4 MB.");
  }
  const file: JobFile = {
    id: randomUUID(),
    kind: isPdf ? "pdf" : "photo",
    name: name.slice(0, 150) || "File",
  };
  const { error } = await bucket().upload(pathOf(job.id, file), bytes, {
    contentType: isPdf ? "application/pdf" : "image/jpeg",
  });
  check("Could not store the file", error);
  const { error: saveError } = await jobs()
    .update({ files: [...job.files, file] })
    .eq("id", job.id);
  check("Could not save the file", saveError);
}

/** The response that sends a file, or null if the job doesn't have it. */
export async function sendFile(
  job: PostedJobRow,
  fileId: string,
): Promise<Response | null> {
  const file = job.files.find((f) => f.id === fileId);
  if (!file) return null;
  const { data } = await bucket().download(pathOf(job.id, file));
  if (!data) return null;
  const pdf = file.kind === "pdf";
  return new Response(await data.arrayBuffer(), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "image/jpeg",
      // A stranger's PDF is saved, not opened on our own address.
      "Content-Disposition": pdf
        ? `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`
        : "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}

// ── The check ─────────────────────────────────────────────────────────────────

export async function getPostedJob(id: string): Promise<PostedJobRow | null> {
  const { data, error } = await jobs()
    .select(JOB_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  check("Could not read the job", error);
  return data as PostedJobRow | null;
}

export async function jobsToCheck(): Promise<PostedJobRow[]> {
  const { data, error } = await jobs()
    .select(JOB_COLUMNS)
    .eq("status", "checking")
    .order("created_at", { ascending: true })
    .limit(50);
  check("Could not list the jobs", error);
  return (data ?? []) as PostedJobRow[];
}

export async function countJobsToCheck(): Promise<number> {
  const { count, error } = await jobs()
    .select("id", { count: "exact", head: true })
    .eq("status", "checking");
  check("Could not count the jobs", error);
  return count ?? 0;
}

/** Other jobs posted with the same email. */
export async function countOthersFrom(row: PostedJobRow): Promise<number> {
  const { count, error } = await jobs()
    .select("id", { count: "exact", head: true })
    .eq("job->>email", row.job.email)
    .neq("id", row.id);
  check("Could not count the jobs", error);
  return count ?? 0;
}

export async function approveJob(row: PostedJobRow): Promise<void> {
  if (row.status !== "checking")
    throw new NotAllowed("This job isn't waiting to be checked.");
  // Our check was slower than their date, so roofers still get time to reply.
  const prices_by = isOver(row.prices_by)
    ? weekAfter(row.prices_by)
    : row.prices_by;
  // The listing first: if it fails, the job is still waiting to be checked.
  const { error } = await getServiceSupabase()
    .from("opportunities")
    .upsert(toPublicRow(row.id, row.job, prices_by));
  check("Could not list the job", error);
  const { data, error: moveError } = await jobs()
    .update({
      status: "live",
      prices_by,
      checked_at: stamp(),
      updated_at: stamp(),
    })
    .eq("id", row.id)
    .eq("status", "checking")
    .select("id");
  check("Could not approve the job", moveError);
  if (!data?.length) {
    // The customer closed or deleted it meanwhile.
    await updatePublicRow(row.id, { status: "closed" });
    throw new NotAllowed("The customer has just taken this job off.");
  }
}

export async function refuseJob(
  row: PostedJobRow,
  reason: string,
): Promise<void> {
  const { error } = await jobs()
    .update({
      status: "refused",
      refused_reason: reason,
      checked_at: stamp(),
      updated_at: stamp(),
    })
    .eq("id", row.id)
    .eq("status", "checking");
  check("Could not refuse the job", error);
}

// ── The roofer ────────────────────────────────────────────────────────────────

export async function getOwnOffer(
  jobId: string,
  orgId: string,
): Promise<OfferRow | null> {
  const { data, error } = await offers()
    .select(OFFER_COLUMNS)
    .eq("job_id", jobId)
    .eq("org_id", orgId)
    .maybeSingle();
  check("Could not read your price", error);
  return data as OfferRow | null;
}

/** What the customer will see about the firm. Null until it has a name. */
export async function describeFirm(orgId: string): Promise<OfferFirm | null> {
  const [profile, pack] = await Promise.all([
    getOrgProfile(orgId),
    getSupplierPack(orgId),
  ]);
  if (!profile?.name?.trim()) return null;
  const cover = normaliseInsurance(profile.insurance)?.public_liability;
  return {
    name: profile.name.trim(),
    company_number: profile.company_number,
    website: profile.website ?? null,
    cover: cover?.amount
      ? { amount: cover.amount, expires_at: cover.expires_at ?? null }
      : null,
    accreditations: [...profile.accreditations, ...profile.certifications],
    // Not who they were for: those clients haven't agreed to it.
    past_jobs: pack.past_jobs
      .slice(0, 3)
      .map((j) => ({ work: j.work, finished: j.finished ?? "" })),
  };
}

export async function sendOffer(
  job: PostedJobRow,
  orgId: string,
  offer: Offer,
  firm: OfferFirm,
): Promise<void> {
  if (job.status !== "live" || isOver(job.prices_by)) {
    throw new NotAllowed("This job has closed.");
  }
  const { error } = await offers().upsert(
    { job_id: job.id, org_id: orgId, offer, firm, updated_at: stamp() },
    { onConflict: "job_id,org_id" },
  );
  check("Could not send your price", error);
  await setBids(
    job.id,
    [orgId],
    offer.type === "price" ? "submitted" : "in-progress",
  );
}

export async function withdrawOffer(
  jobId: string,
  orgId: string,
): Promise<void> {
  const { data, error } = await offers()
    .delete()
    .eq("job_id", jobId)
    .eq("org_id", orgId)
    .is("chosen_at", null)
    .select("id");
  check("Could not withdraw", error);
  if (data?.length) await setBids(jobId, [orgId], "no-bid");
}

/** Keeps My bids in step. */
async function setBids(
  jobId: string,
  orgIds: string[],
  status: "submitted" | "in-progress" | "won" | "lost" | "no-bid",
): Promise<void> {
  if (orgIds.length === 0) return;
  const { error } = await getServiceSupabase()
    .from("bid_pipeline")
    .upsert(
      orgIds.map((org_id) => ({
        opportunity_id: jobId,
        org_id,
        status,
        updated_at: stamp(),
      })),
      { onConflict: "opportunity_id,org_id" },
    );
  // The price or choice is already saved, so a failure here mustn't undo it.
  if (error) console.error("[posted-jobs] My bids:", error.message);
}

export interface CustomerNews {
  job_id: string;
  title: string;
  /** Chosen, closed or deleted, so there is nobody to ring about a price. */
  closed: boolean;
}

/** Jobs where the customer has given this firm their details, newest first. */
export async function getCustomerNews(orgId: string): Promise<CustomerNews[]> {
  const { data, error } = await offers()
    .select("job_id, posted_jobs!inner(status, job)")
    .eq("org_id", orgId)
    .not("shared_at", "is", null)
    .order("shared_at", { ascending: false });
  check("Could not read customers' replies", error);
  return (data ?? []).map((o) => {
    const job = [o.posted_jobs].flat()[0] as Pick<
      PostedJobRow,
      "status" | "job"
    >;
    return {
      job_id: o.job_id as string,
      title: job.job.title,
      closed: job.status !== "live",
    };
  });
}
