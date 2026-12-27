export const maxDuration = 60

import { aiErrorResponse, isAiStopped } from "@/lib/ai-stopped";
import { NextRequest, NextResponse } from 'next/server'
import { extractText, ALLOWED_EXTENSIONS } from '@/lib/extractors'
import { extractRFPQuestions, MAX_DOCUMENT_CHARS } from '@/lib/rfp-extract'
import { unreadable } from '@/lib/tender-docs'
import { checkRateLimit } from '@/lib/rate-limit'

const MAX_FILE_SIZE = 4 * 1024 * 1024

export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, 'upload')
  if (limited) return limited

  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json({ error: `Unsupported format: ${ext}` }, { status: 400 })
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'This file is over 4 MB. Try saving a smaller copy.' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    let extraction
    try {
      extraction = await extractText(buffer, file.name, file.type)
    } catch (err) {
      if (isAiStopped(err)) throw err
      return NextResponse.json({ error: unreadable(file.name, err) }, { status: 400 })
    }

    if (!extraction.text.trim()) {
      return NextResponse.json({ error: 'No readable text found in file' }, { status: 400 })
    }

    const questions = await extractRFPQuestions(extraction.text)

    return NextResponse.json({
      questions,
      total: questions.length,
      // Goes back with the questions when drafting, so answers use what the form
      // says about the job.
      text: extraction.text.replace(/\0/g, '').slice(0, MAX_DOCUMENT_CHARS),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[rfp/extract]', message)
    return aiErrorResponse(
      error,
      "We couldn't read this form just now. Please try again in a few minutes.",
    )
  }
}
