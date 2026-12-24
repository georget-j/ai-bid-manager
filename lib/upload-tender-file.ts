// Sends one of the buyer's files to the server, from a page. Vercel refuses a
// request over 4.5 MB before our code sees it, so size is checked here first.

const MAX_MB = 4;

export const TENDER_FILE_TYPES = ".pdf,.docx,.xlsx,.txt,.md";
export const TENDER_FILE_HINT = `PDF, Word (.docx), Excel (.xlsx) or text, up to ${MAX_MB} MB each.`;

/** Returns what went wrong, or null when the file is in. */
export async function uploadTenderFile(
  opportunityId: string,
  file: File,
): Promise<string | null> {
  if (file.size > MAX_MB * 1024 * 1024) {
    return `${file.name} is over ${MAX_MB} MB. Save a smaller copy or split it in two.`;
  }
  const body = new FormData();
  body.append("file", file);
  try {
    const res = await fetch(
      `/api/opportunities/${opportunityId}/tender-documents/upload`,
      { method: "POST", body },
    );
    if (res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return `We couldn't add ${file.name}. ${data.error ?? "Try again."}`;
  } catch {
    return `We couldn't add ${file.name}. Check your connection and try again.`;
  }
}
