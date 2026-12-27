import OpenAI from 'openai'
import { createOpenAI } from '@ai-sdk/openai'
import { aiFetch } from './ai-status'

if (!process.env.OPENAI_API_KEY) {
  throw new Error('OPENAI_API_KEY environment variable is not set')
}

// The only OpenAI client: anything that makes its own misses aiFetch.
export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  fetch: aiFetch,
})

// AI SDK provider — used for streamObject in the ask route
export const aiOpenAI = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY!,
  fetch: aiFetch,
})

export const EMBEDDING_MODEL = 'text-embedding-3-small'
export const EMBEDDING_DIMENSIONS = 1536

// Used for every AI feature. Compared with gpt-6.1-terra and gpt-6.2-sol on a real
// roofing tender in December 2026: it found the same questions and invented
// nothing, at about a tenth of the price or less.
//
// Calls set reasoning_effort: "low" for drafting answers and finding questions,
// "none" for the rest. `temperature` is only accepted with "none".
export const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL ?? 'gpt-6-luna'

/**
 * One tiny question, so a stoppage is noticed before a roofer meets it, and the
 * warning goes once it's over. aiFetch does the noticing.
 */
export async function checkAi(): Promise<boolean> {
  try {
    await openai.chat.completions.create(
      {
        model: CHAT_MODEL,
        reasoning_effort: 'none',
        messages: [{ role: 'user', content: 'Reply OK' }],
        max_completion_tokens: 16,
      },
      { timeout: 20_000, maxRetries: 0 },
    )
    return true
  } catch {
    return false
  }
}
