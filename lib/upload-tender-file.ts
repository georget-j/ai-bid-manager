// Sends the buyer's files to the server, from a page. Sites often hand out the
// whole pack as one ZIP, so those are opened here and sent file by file.

const MB = 1024 * 1024;
/** Vercel refuses a request over 4.5 MB, so bigger files go straight to storage. */
const DIRECT_BYTES = 4 * MB;
const MAX_MB = 10;
/** A stop for a ZIP that would fill the browser's memory. */
const MAX_UNZIPPED_BYTES = 300 * MB;
const MAX_ZIP_FILES = 50;

const READABLE = /\.(pdf|docx|xlsx|xlsm|xls|csv|txt|md)$/i;
const ZIP = /\.zip$/i;

export const TENDER_FILE_TYPES =
  ".zip,.pdf,.docx,.xlsx,.xlsm,.xls,.csv,.txt,.md";
export const TENDER_FILE_HINT = `The whole ZIP, or PDF, Word (.docx) and Excel files up to ${MAX_MB} MB each.`;

export interface Unpacked {
  files: File[];
  /** Why each file that was left out was left out. */
  problems: string[];
}

function whyNot(name: string, size: number): string | null {
  if (/\.doc$/i.test(name))
    return `${name} is an old Word file. Open it, save it as .docx, then add it.`;
  if (!READABLE.test(name))
    return `We can't read ${name}. Keep your own copy to look at.`;
  if (size > MAX_MB * MB)
    return `${name} is over ${MAX_MB} MB. If it's drawings, just keep your own copy.`;
  return null;
}

/** Opens any ZIPs, and sorts out what we can read. */
export async function unpackTenderFiles(picked: File[]): Promise<Unpacked> {
  const files: File[] = [];
  const problems: string[] = [];
  const taken = new Set<string>();
  let unzipped = 0;

  function take(file: File, path: string[]) {
    const problem = whyNot(file.name, file.size);
    if (problem) {
      problems.push(problem);
      return;
    }
    // Packs repeat names, such as "Appendix A.pdf" in each lot's folder.
    let name = file.name;
    for (let i = path.length - 1; taken.has(name) && i >= 0; i--) {
      name = `${path[i]} - ${name}`;
    }
    if (taken.has(name)) return;
    taken.add(name);
    files.push(
      name === file.name ? file : new File([file], name, { type: file.type }),
    );
  }

  async function open(zip: File, path: string[], depth: number) {
    const { default: JSZip } = await import("jszip");
    let entries;
    try {
      entries = Object.values(
        (await JSZip.loadAsync(await zip.arrayBuffer())).files,
      );
    } catch {
      problems.push(
        `We couldn't open ${zip.name}. It may have a password. Open it yourself and add the files inside.`,
      );
      return;
    }
    for (const entry of entries) {
      const parts = entry.name.split(/[\\/]/);
      const name = parts.pop() ?? "";
      if (entry.dir || !name || /^(\.|~\$)/.test(name)) continue;
      if (parts.includes("__MACOSX") || name === "Thumbs.db") continue;
      const inner = ZIP.test(name);
      // Nothing is unpacked before we know we can use it.
      const problem = inner ? null : whyNot(name, 0);
      if (problem) {
        problems.push(problem);
        continue;
      }
      if (files.length >= MAX_ZIP_FILES || unzipped > MAX_UNZIPPED_BYTES) {
        problems.push(
          `${zip.name} is very big, so we stopped part way. Add the other files yourself.`,
        );
        return;
      }
      try {
        const data = await entry.async("arraybuffer");
        unzipped += data.byteLength;
        const file = new File([data], name);
        const at = [...path, ...parts];
        if (!inner) take(file, at);
        else if (depth < 2) await open(file, at, depth + 1);
        else problems.push(`${name} is a ZIP inside a ZIP. Add it on its own.`);
      } catch {
        problems.push(`We couldn't open ${name}. Add it on its own.`);
      }
    }
  }

  for (const file of picked) {
    if (ZIP.test(file.name)) await open(file, [], 1);
    else take(file, []);
  }
  return { files, problems };
}

/** Sends a big file straight to storage. Returns where it went. */
async function sendToStorage(opportunityId: string, file: File) {
  const res = await fetch(
    `/api/opportunities/${opportunityId}/tender-documents/upload-link`,
    { method: "POST" },
  );
  if (!res.ok) throw new Error();
  const { path, token } = (await res.json()) as { path: string; token: string };
  const { createClient } = await import("@supabase/supabase-js");
  const { error } = await createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  )
    .storage.from("tender-docs")
    .uploadToSignedUrl(path, token, file);
  if (error) throw error;
  return path;
}

/** Returns what went wrong, or null when the file is in. */
export async function uploadTenderFile(
  opportunityId: string,
  file: File,
): Promise<string | null> {
  try {
    const body = new FormData();
    if (file.size > DIRECT_BYTES) {
      body.append("path", await sendToStorage(opportunityId, file));
      body.append("name", file.name);
    } else {
      body.append("file", file);
    }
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
