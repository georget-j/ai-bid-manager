import { aiErrorResponse, isAiStopped } from "@/lib/ai-stopped";
import { NextRequest, NextResponse } from "next/server";
import { unreadable } from "@/lib/tender-docs";
import {
  deleteDocument,
  hasReadableText,
  ingestDocument,
} from "@/lib/documents";
import { extractText, ALLOWED_EXTENSIONS } from "@/lib/extractors";
import { PHOTO_TYPES } from "@/lib/extractors/photo";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServiceSupabase } from "@/lib/supabase";
import { getRequestOrgId } from "@/lib/org";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

// Reading a photo takes the AI a few seconds.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, "upload");
  if (limited) return limited;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const clientId = (formData.get("client_id") as string | null) || null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json(
        {
          error: `Unsupported file type "${ext}". Supported formats: ${ALLOWED_EXTENSIONS.join(", ")}`,
        },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File too large. Maximum size is 5MB." },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let extraction;
    try {
      extraction = await extractText(buffer, file.name, file.type);
    } catch (err) {
      if (isAiStopped(err)) throw err;
      return NextResponse.json(
        { error: unreadable(file.name, err) },
        { status: 400 },
      );
    }

    if (!extraction.text.trim()) {
      return NextResponse.json(
        {
          error:
            ext in PHOTO_TYPES
              ? "We couldn't find any words in this photo. Photos of certificates and letters work. Photos of a job don't yet."
              : "File appears to be empty or contains no readable text.",
        },
        { status: 400 },
      );
    }

    const orgId = await getRequestOrgId();
    if (!orgId) {
      return NextResponse.json(
        { error: "No organisation found" },
        { status: 403 },
      );
    }

    const supabase = getServiceSupabase();
    const { data: existing } = await supabase
      .from("documents")
      .select("id, title, created_at")
      .eq("file_name", file.name)
      .eq("org_id", orgId)
      .limit(1)
      .single();

    // One saved while the AI was down has nothing an answer can use, so this copy
    // takes its place.
    const unusable = existing && !(await hasReadableText(existing.id));
    if (existing && !unusable) {
      return NextResponse.json(
        {
          duplicate: true,
          existing_id: existing.id,
          existing_title: existing.title,
          existing_created_at: existing.created_at,
          warning:
            "A document with this filename already exists. Delete the existing document first if you want to replace it.",
        },
        { status: 409 },
      );
    }
    const result = await ingestDocument({
      text: extraction.text,
      title: extraction.title,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sourceType: "upload",
      pageCount: extraction.pageCount,
      wordCount: extraction.wordCount,
      extractionWarnings: extraction.warnings,
      fileSizeBytes: file.size,
      orgId,
      clientId,
    });
    // Last, so a failure doesn't lose the one they had.
    if (existing) await deleteDocument(existing.id);

    return NextResponse.json({ ...result, warnings: extraction.warnings });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[upload]", message);
    return aiErrorResponse(
      error,
      "We couldn't add this file just now. Please try again.",
    );
  }
}
