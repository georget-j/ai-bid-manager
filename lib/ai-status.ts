import { emailAdmins } from "./admin-email";
import { stoppedResponse, whyStopped, type StopReason } from "./ai-stopped";
import { escapeHtml } from "./html";
import { getServiceSupabase } from "./supabase-service";

export interface AiStop {
  reason: StopReason;
  fixUrl: string;
  since: string;
}

/** What to tell an operator, and what the link to OpenAI's page says. */
export const STOP_TEXT: Record<StopReason, { why: string; link: string }> = {
  credit: {
    why: "Our OpenAI account has run out of credit.",
    link: "Add credit",
  },
  limit: {
    why: "We've reached a spending limit set on OpenAI.",
    link: "Raise the limit",
  },
  key: { why: "OpenAI no longer accepts our key.", link: "Check the key" },
};

const ROW = "openai";

const CLEAR_EVERY_MS = 60_000;
let lastCleared = 0;

/** The current stoppage, or null while the AI works. */
export async function getAiStop(): Promise<AiStop | null> {
  const { data } = await getServiceSupabase()
    .from("ai_status")
    .select("reason, fix_url, stopped_at")
    .eq("id", ROW)
    .not("stopped_at", "is", null)
    .maybeSingle();
  return data && data.reason in STOP_TEXT
    ? { reason: data.reason, fixUrl: data.fix_url, since: data.stopped_at }
    : null;
}

async function recordStop(reason: StopReason, fixUrl: string): Promise<void> {
  lastCleared = 0;
  const now = new Date().toISOString();
  const seen = { reason, fix_url: fixUrl, last_failed_at: now };
  const status = getServiceSupabase().from("ai_status");
  const { data: started, error } = await status
    .update({ ...seen, stopped_at: now })
    .eq("id", ROW)
    .is("stopped_at", null)
    .select("id");
  if (error) throw new Error(error.message);

  if (!started.length) {
    // Already known. The reason can change: credit goes in, then the limit is hit.
    await status.update(seen).eq("id", ROW);
    return;
  }
  // Only the call that found it gets here, so one email for each stoppage.
  const { why, link } = STOP_TEXT[reason];
  await emailAdmins(
    "The AI has stopped working",
    `<p>${why} Roofers can't get explanations, drafts or scores until it's put right.</p><p><a href="${escapeHtml(fixUrl)}">${link}</a></p>`,
  );
}

async function recordWorking(startedAt: number): Promise<void> {
  if (Date.now() - lastCleared < CLEAR_EVERY_MS) return;
  lastCleared = Date.now();
  await getServiceSupabase()
    .from("ai_status")
    .update({ stopped_at: null, reason: null, fix_url: null })
    .eq("id", ROW)
    // A call that began before the last refusal doesn't show it's over.
    .lt("last_failed_at", new Date(startedAt).toISOString());
}

/** `fetch` for every call to OpenAI. Notices when it refuses us, and when it stops. */
export const aiFetch: typeof fetch = async (input, init) => {
  const startedAt = Date.now();
  const res = await fetch(input, init);
  try {
    if (res.ok) {
      await recordWorking(startedAt);
      return res;
    }
    const stop = whyStopped(
      res.status,
      await res
        .clone()
        .json()
        .catch(() => null),
    );
    if (!stop) return res;
    console.error(`[ai] OpenAI refused us: ${stop.reason}`);
    await recordStop(stop.reason, stop.fixUrl).catch((err) =>
      console.error("[ai] could not record it:", err),
    );
    return stoppedResponse();
  } catch (err) {
    console.error("[ai] could not record the status:", err);
    return res;
  }
};
