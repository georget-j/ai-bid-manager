import OpenAI from 'openai'
import { createOpenAI } from '@ai-sdk/openai'

if (!process.env.OPENAI_API_KEY) {
  throw new Error('OPENAI_API_KEY environment variable is not set')
}

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

// AI SDK provider — used for streamObject in the ask route
export const aiOpenAI = createOpenAI({ apiKey: process.env.OPENAI_API_KEY! })

export const EMBEDDING_MODEL = 'text-embedding-3-small'
export const EMBEDDING_DIMENSIONS = 1536

// Used for every AI feature. Compared with gpt-6.1-terra and gpt-6.2-sol on a real
// roofing tender in December 2026: it found the same questions and invented
// nothing, at about a tenth of the price or less.
//
// Calls set reasoning_effort: "low" for drafting answers and finding questions,
// "none" for the rest. `temperature` is only accepted with "none".
export const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL ?? 'gpt-6-luna'
