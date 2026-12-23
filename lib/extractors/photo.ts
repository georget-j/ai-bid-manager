import * as z from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import type { ExtractionResult } from "../types/ingestion";

export const PHOTO_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const PhotoSchema = z.object({
  text: z
    .string()
    .describe("every word and number in the photo, or empty if it has none"),
  title: z
    .string()
    .describe(
      'a short name for the document, such as "Public liability certificate, Aviva"',
    ),
  hard_to_read: z.boolean().describe("true if any of it was unclear"),
});

const PROMPT = `This is a photo of a document that a roofing business keeps, such as an insurance certificate, an accreditation or a letter.
Copy out all of its text exactly, line by line, keeping each label next to its value. Copy names, numbers, amounts and dates exactly as printed. Where you can't read something, write [unreadable]. Never guess, correct or complete it.
If the photo has no document in it, such as a photo of a roof, leave text empty.`;

export async function extract(
  buffer: Buffer,
  fileName: string,
): Promise<ExtractionResult> {
  // Loaded here because the other file types don't need an AI key.
  const { openai, CHAT_MODEL } = await import("../openai");
  const ext = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  const completion = await openai.chat.completions.parse({
    model: CHAT_MODEL,
    reasoning_effort: "low",
    messages: [
      { role: "system", content: PROMPT },
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: {
              url: `data:${PHOTO_TYPES[ext]};base64,${buffer.toString("base64")}`,
              detail: "high",
            },
          },
        ],
      },
    ],
    response_format: zodResponseFormat(PhotoSchema, "photo_text"),
  });

  const read = completion.choices[0]?.message.parsed;
  const text = read?.text.trim() ?? "";
  return {
    text,
    title: read?.title.trim() || fileName.replace(/\.[^.]+$/, ""),
    warnings:
      read?.hard_to_read && text
        ? ["Parts of this photo were hard to read. Check it, or take it again."]
        : [],
    wordCount: text.split(/\s+/).filter(Boolean).length,
  };
}
