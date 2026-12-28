import { emailAdmins } from "./admin-email";
import { withCaching } from "./ai-cache";
import { stoppedResponse, whyStopped, type StopReason } from "./ai-stopped";
import {
  readUsage,
  takeAllowance,
  type Allowance,
  type Usage,
} from "./ai-usage";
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

/** Records whether OpenAI is refusing us. Swaps its refusal for ours. */
async function noticeStop(res: Response, startedAt: number): Promise<Response> {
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
}

/** Settles up from the reply, before whoever asked sees the end of it. */
async function settleFrom(
  res: Response,
  settle: Allowance["settle"],
): Promise<Response> {
  if (!res.ok) {
    await settle(null);
    return res;
  }
  if (!res.headers.get("content-type")?.includes("event-stream")) {
    const reply = await res
      .clone()
      .json()
      .catch(() => null);
    const usage = readUsage(reply);
    // If it doesn't say, the guess stands.
    if (usage) await settle(usage);
    return res;
  }
  // The usage is in the last events of a stream. If the reader stops early we never
  // see them, and the guess stands.
  const decoder = new TextDecoder();
  let rest = "";
  let usage: Usage | null = null;
  const read = (line: string) => {
    if (!line.startsWith("data:") || !line.includes('"usage"')) return;
    try {
      const event = JSON.parse(line.slice(5));
      usage = readUsage(event.response ?? event) ?? usage;
    } catch {
      // Not one we need.
    }
  };
  const watched = res.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        const lines = (rest + decoder.decode(chunk, { stream: true })).split(
          "\n",
        );
        rest = lines.pop() ?? "";
        lines.forEach(read);
      },
      async flush() {
        read(rest);
        if (usage) await settle(usage);
      },
    }),
  );
  return new Response(watched, res);
}

/** Longer than any reply we ask for, so one that never ends can't run up a bill. */
const MAX_OUTPUT_TOKENS = 32_000;

/** Adds what every request to a chat model needs. */
function complete(body: Record<string, unknown>): Record<string, unknown> {
  if (body.messages) {
    return {
      max_completion_tokens: MAX_OUTPUT_TOKENS,
      ...body,
      // Or a stream never says what it used.
      ...(body.stream === true && { stream_options: { include_usage: true } }),
    };
  }
  return body.input && String(body.model).startsWith("gpt-")
    ? { max_output_tokens: MAX_OUTPUT_TOKENS, ...body }
    : body;
}

/**
 * `fetch` for every call to OpenAI. Holds it to our limits, asks OpenAI to keep only the
 * parts of a prompt that are sent again, and notices when it refuses us.
 */
export const aiFetch: typeof fetch = async (input, init) => {
  if (typeof init?.body !== "string") return fetch(input, init);
  const body = complete(JSON.parse(init.body));

  const { refused, settle } = await takeAllowance(body);
  if (refused) return stoppedResponse(refused);

  const send = (useMarks: boolean) =>
    fetch(input, {
      ...init,
      body: JSON.stringify(withCaching(body, useMarks)),
    });
  const startedAt = Date.now();
  try {
    let res = await send(true);
    // Caching only saves money, so a request never fails because of it.
    if (
      res.status === 400 &&
      (await res.clone().text()).includes("prompt_cache")
    ) {
      console.error("[ai] OpenAI refused the cache marks. Sent without them.");
      res = await send(false);
    }
    return await settleFrom(await noticeStop(res, startedAt), settle);
  } catch (err) {
    // It never got there. If we gave up on it instead, OpenAI may still charge, so the
    // guess stands. Otherwise asking and leaving would be a way round the limits.
    if (!init.signal?.aborted) await settle(null);
    throw err;
  }
};
