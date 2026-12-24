// Photos of past jobs. The picture is a file in storage, in a folder for the firm;
// which job it belongs to is kept with the job (supplier_packs.past_jobs).

import { randomUUID } from "node:crypto";
import { getServiceSupabase } from "@/lib/supabase-service";
import {
  MAX_JOB_PHOTOS,
  MAX_JOBS,
  type JobPhoto,
  type PastJob,
} from "@/lib/supplier-pack/types";

const BUCKET = "job-photos";
/** The browser shrinks photos first (app/supplier-lists/shrink-photo.ts). */
export const MAX_PHOTO_BYTES = 200_000;
const MAX_SIDE = 2000;
/** Twice what a full set of jobs can hold, so leftovers never block a firm. */
const MAX_STORED = MAX_JOBS * MAX_JOB_PHOTOS * 2;
/** Vercel refuses to send more than 4.5 MB, and the logo needs some of it. */
const MAX_FILE_BYTES = 3_500_000;

const pathOf = (orgId: string, id: string) => `${orgId}/${id}.jpg`;
const bucket = () => getServiceSupabase().storage.from(BUCKET);

/** Reads the size from a JPEG's frame header. Null when it isn't a JPEG. */
export function jpegSize(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      const [height, width] = [view.getUint16(at + 5), view.getUint16(at + 7)];
      return width > 0 && height > 0 ? { width, height } : null;
    }
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

export class PhotoRefused extends Error {}

export async function savePhoto(
  orgId: string,
  bytes: Uint8Array,
): Promise<Omit<JobPhoto, "stage">> {
  const size = bytes.length <= MAX_PHOTO_BYTES ? jpegSize(bytes) : null;
  if (!size || size.width > MAX_SIDE || size.height > MAX_SIDE) {
    throw new PhotoRefused("That photo couldn’t be used. Try another one.");
  }
  const { data: stored } = await bucket().list(orgId, { limit: MAX_STORED });
  if ((stored?.length ?? 0) >= MAX_STORED) {
    throw new PhotoRefused("You’ve added as many photos as we can keep.");
  }
  const id = randomUUID();
  const { error } = await bucket().upload(pathOf(orgId, id), bytes, {
    contentType: "image/jpeg",
  });
  if (error) throw new Error(`Failed to save photo: ${error.message}`);
  return { id, ...size };
}

/** Looks only in the firm's own folder. */
export async function getPhoto(
  orgId: string,
  id: string,
): Promise<Uint8Array | null> {
  const { data, error } = await bucket().download(pathOf(orgId, id));
  return error || !data ? null : new Uint8Array(await data.arrayBuffer());
}

/** Deletes photos that were on a job and no longer are on any. */
export async function deleteDroppedPhotos(
  orgId: string,
  before: PastJob[],
  after: PastJob[],
): Promise<void> {
  const ids = (jobs: PastJob[]) =>
    jobs.flatMap((job) => (job.photos ?? []).map((photo) => photo.id));
  const kept = new Set(ids(after));
  const gone = ids(before).filter((id) => !kept.has(id));
  if (gone.length === 0) return;
  const { error } = await bucket().remove(gone.map((id) => pathOf(orgId, id)));
  // The job is saved either way. A leftover file isn't worth an error.
  if (error) console.error("[job-photos] delete failed:", error.message);
}

/**
 * The pictures for a Word file, by photo id. Every job gets its first photo before
 * any gets a second, so a file that fills up is still fair to each job.
 */
export async function photosFor(
  orgId: string,
  jobs: PastJob[],
): Promise<Map<string, Uint8Array>> {
  const found = new Map<string, Uint8Array>();
  let total = 0;
  for (let round = 0; round < MAX_JOB_PHOTOS; round++) {
    const ids = jobs.flatMap((job) => job.photos?.[round]?.id ?? []);
    const files = await Promise.all(ids.map((id) => getPhoto(orgId, id)));
    for (const [i, file] of files.entries()) {
      if (!file) continue;
      if (total + file.length > MAX_FILE_BYTES) return found;
      total += file.length;
      found.set(ids[i], file);
    }
  }
  return found;
}
