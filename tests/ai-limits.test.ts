import { beforeEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

const rpc = vi.hoisted(() => vi.fn());
const user = vi.hoisted(() => ({
  now: null as { id: string; email: string } | null,
}));
const request = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    rpc,
    from: () => ({
      update: () => ({ eq: () => ({ lt: async () => ({ error: null }) }) }),
    }),
  }),
}));
vi.mock("next/headers", () => ({
  headers: async () => request.headers,
  cookies: async () => ({ getAll: () => [] }),
}));
vi.mock("@/lib/supabase-server", () => ({ getAuthUser: async () => user.now }));
vi.mock("@/lib/org", () => ({ getOrgIdForUser: async () => "firm-1" }));

import { CACHE_TO_HERE, takesCacheMarks, withCaching } from "@/lib/ai-cache";
import { aiFetch } from "@/lib/ai-status";
import { AI_STOPPED, refusalText, USED_UP } from "@/lib/ai-stopped";
import {
  costMicros,
  LIMITS,
  likelyMicros,
  readUsage,
  sharedLimitReached,
} from "@/lib/ai-usage";
import { buildSystemPrompt, buildUserPrompt } from "@/lib/prompts";
import { PROFILE_CHUNK_ID } from "@/lib/profile-facts";

const MODEL = "gpt-6-luna";
const GUEST =
  "guest-11111111-1111-4111-8111-111111111111@ai-bid-manager.vercel.app";
const USAGE = {
  prompt_tokens: 3000,
  completion_tokens: 1000,
  prompt_tokens_details: { cached_tokens: 2000, cache_write_tokens: 0 },
};

let limit: string | null;
let sent: Array<Record<string, unknown>>;
const called = (name: string) =>
  rpc.mock.calls.filter(([n]) => n === name).map(([, args]) => args);

function openAiReplies(...replies: Array<() => Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return (replies.length > 1 ? replies.shift()! : replies[0])();
    }),
  );
}
const ok = () => Response.json({ choices: [], usage: USAGE });
const client = () => new OpenAI({ apiKey: "x", fetch: aiFetch });
const ask = (content = "Hi") =>
  client().chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content }],
  });

beforeEach(() => {
  limit = null;
  sent = [];
  user.now = { id: "u1", email: "a@example.com" };
  request.headers = new Headers();
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) => ({
    data: name === "take_ai_allowance" ? limit : null,
    error: null,
  }));
  openAiReplies(ok);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the limits", () => {
  it("count a firm's call towards the firm and the site", async () => {
    await ask();
    expect(called("take_ai_allowance")[0]).toMatchObject({
      p_who: ["org:firm-1", "site"],
      p_day_limits: [LIMITS.firm.day, LIMITS.site.day],
      p_month_limits: [LIMITS.firm.month, LIMITS.site.month],
    });
  });

  it("are lower for a guest, and hold all guests together", async () => {
    user.now = { id: "u1", email: GUEST };
    await ask();
    expect(called("take_ai_allowance")[0]).toMatchObject({
      p_who: ["org:firm-1", "guests", "site"],
      p_day_limits: [LIMITS.guest.day, LIMITS.guests.day, LIMITS.site.day],
    });
    user.now = null;
    request.headers = new Headers();
    await ask();
    expect(called("take_ai_allowance")[1].p_who).toEqual(["guests", "site"]);
  });

  it("know our own overnight work by its secret only", async () => {
    vi.stubEnv("CRON_SECRET", "s3");
    user.now = null;
    request.headers = new Headers({ authorization: "Bearer s3" });
    await ask();
    request.headers = new Headers({ authorization: "Bearer undefined" });
    await ask();
    expect(called("take_ai_allowance").map((c) => c.p_who[0])).toEqual([
      "system",
      "guests",
    ]);
  });

  it.each([
    ["org:firm-1:day", USED_UP.firmDay],
    ["org:firm-1:month", USED_UP.firmMonth],
    ["site:day", USED_UP.site],
  ])("stop the call before OpenAI at %s, and say why", async (hit, text) => {
    limit = hit;
    const err = await ask().catch((e) => e);
    expect(refusalText(err)).toBe(text);
    expect(fetch).not.toHaveBeenCalled();
    expect(called("take_ai_allowance")).toHaveLength(1);
  });

  it("ask a guest to make an account", async () => {
    user.now = { id: "u1", email: GUEST };
    limit = "org:firm-1:day";
    expect(refusalText(await ask().catch((e) => e))).toBe(USED_UP.guest);
  });

  it("don't stop anyone when our own count can't be read", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(ask()).resolves.toBeTruthy();
  });
});

describe("settling up", () => {
  const change = () => called("settle_ai_usage")[0];

  it("swaps the guess for the real cost", async () => {
    await ask();
    const aside = called("take_ai_allowance")[0].p_micros;
    // 1,000 at full price, 2,000 at a tenth, and 1,000 out.
    expect(change()).toMatchObject({
      p_micros_change: 100 + 20 + 500 - aside,
      p_calls: 1,
      p_cached_tokens: 2000,
    });
  });

  it("reads the cost at the end of a stream", async () => {
    const events = [
      { choices: [{ index: 0, delta: { content: "Hello" } }], usage: null },
      { choices: [], usage: USAGE },
    ];
    openAiReplies(
      () =>
        new Response(
          events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") +
            "data: [DONE]\n\n",
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
    const stream = await client().chat.completions.create({
      model: MODEL,
      messages: [],
      stream: true,
    });
    let text = "";
    for await (const part of stream) {
      text += part.choices[0]?.delta?.content ?? "";
    }
    expect(text).toBe("Hello");
    expect(sent[0].stream_options).toEqual({ include_usage: true });
    expect(change()).toMatchObject({ p_calls: 1, p_output_tokens: 1000 });
  });

  it("gives back what was set aside when OpenAI refuses", async () => {
    openAiReplies(() =>
      Response.json({ error: { code: "x" } }, { status: 400 }),
    );
    await ask().catch(() => {});
    const aside = called("take_ai_allowance")[0].p_micros;
    expect(change()).toMatchObject({ p_micros_change: -aside, p_calls: 0 });
  });

  it("keeps it when the person leaves part way, as OpenAI may still charge", async () => {
    const abort = new AbortController();
    vi.stubGlobal("fetch", async () => {
      abort.abort();
      throw new DOMException("Aborted", "AbortError");
    });
    await client()
      .chat.completions.create(
        { model: MODEL, messages: [] },
        { signal: abort.signal, maxRetries: 0 },
      )
      .catch(() => {});
    expect(called("take_ai_allowance")).toHaveLength(1);
    expect(called("settle_ai_usage")).toHaveLength(0);
  });
});

describe("costs", () => {
  it("charge more to keep a prompt, and for looking online", () => {
    const none = { input: 0, cached: 0, cacheWrite: 0, output: 0, searches: 0 };
    expect(costMicros(MODEL, { ...none, input: 1000, cacheWrite: 1000 })).toBe(
      125,
    );
    expect(costMicros(MODEL, { ...none, searches: 2 })).toBe(20_000);
    expect(costMicros("a-new-model", { ...none, input: 1000 })).toBe(5000);
  });

  it("read both of OpenAI's ways of saying what was used", () => {
    expect(
      readUsage({
        output: [{ type: "web_search_call" }, { type: "message" }],
        usage: {
          input_tokens: 10,
          output_tokens: 5,
          input_tokens_details: { cached_tokens: 4 },
        },
      }),
    ).toEqual({ input: 10, cached: 4, cacheWrite: 0, output: 5, searches: 1 });
    expect(readUsage({})).toBeNull();
  });

  it("don't count a photo as millions of words", () => {
    const url = `data:image/jpeg;base64,${"A".repeat(4_000_000)}`;
    const body = {
      model: MODEL,
      messages: [{ role: "user", content: [{ image_url: { url } }] }],
    };
    expect(likelyMicros(body)).toBeLessThan(2000);
  });
});

describe("caching", () => {
  const marked = `Rules${CACHE_TO_HERE}Question`;
  const breakpoint = { prompt_cache_breakpoint: { mode: "explicit" } };

  it("is only asked of models that take it", () => {
    expect(
      ["gpt-6-luna", "gpt-5.6-terra", "gpt-6.1-terra"].every(takesCacheMarks),
    ).toBe(true);
    expect(
      ["gpt-5.5", "gpt-4o-mini", "text-embedding-3-small"].some(
        takesCacheMarks,
      ),
    ).toBe(false);
  });

  it("keeps up to the mark and nothing else", async () => {
    await ask(marked);
    expect(sent[0]).toMatchObject({
      prompt_cache_options: { mode: "explicit" },
      messages: [
        {
          content: [
            { type: "text", text: "Rules", ...breakpoint },
            { type: "text", text: "Question" },
          ],
        },
      ],
    });
    await ask("Nothing shared");
    expect(sent[1]).toMatchObject({
      prompt_cache_options: { mode: "explicit" },
      messages: [{ content: "Nothing shared" }],
    });
  });

  it("works through the AI SDK, which writes drafts as you watch", async () => {
    openAiReplies(() => new Response("", { status: 400 }));
    const { textStream } = streamText({
      model: createOpenAI({ apiKey: "x", fetch: aiFetch })(MODEL),
      messages: [
        { role: "system", content: marked },
        { role: "user", content: marked },
      ],
      onError: () => {},
    });
    for await (const part of textStream) void part;
    const input = sent[0].input as Array<{ content: unknown }>;
    for (const message of input) {
      expect(message.content).toEqual([
        { type: "input_text", text: "Rules", ...breakpoint },
        { type: "input_text", text: "Question" },
      ]);
    }
  });

  it("never lets a mark reach OpenAI", () => {
    for (const body of [
      { model: "gpt-5.5", messages: [{ role: "user", content: marked }] },
      { model: MODEL, input: marked },
      { model: MODEL, messages: [{ role: "user", content: marked.repeat(9) }] },
    ]) {
      const out = JSON.stringify(withCaching(body));
      expect(out).not.toContain("cache-to-here");
      expect(out.split("prompt_cache_breakpoint").length - 1).toBeLessThan(5);
    }
  });

  it("sends the request without marks if OpenAI refuses them", async () => {
    openAiReplies(
      () =>
        Response.json(
          { error: { message: "Unknown parameter: 'prompt_cache_options'." } },
          { status: 400 },
        ),
      ok,
    );
    await ask(marked);
    expect(sent[1].messages).toEqual([
      { role: "user", content: "RulesQuestion" },
    ]);
    expect(sent[1]).not.toHaveProperty("prompt_cache_options");
    expect(called("take_ai_allowance")).toHaveLength(1);
  });

  it("starts every draft on a tender with the same words", () => {
    const chunk = (id: string, content: string) => ({
      id,
      document_id: id,
      document_title: id,
      content,
      similarity: 1,
      metadata: null,
    });
    const firm = chunk(PROFILE_CHUNK_ID, "Smith Roofing, 12 people");
    const draft = (question: string, found: string) =>
      buildUserPrompt(
        question,
        [firm, chunk(found, found)],
        undefined,
        undefined,
        "Site open from 26 July",
      ).split(CACHE_TO_HERE);
    const [a, b] = [draft("Safety?", "scaffold"), draft("Plan?", "weeks")];
    expect(a).toHaveLength(2);
    expect(a[0]).toBe(b[0]);
    expect(a[0]).toMatch(/Smith Roofing[\s\S]*26 July/);
    expect(a[1]).toMatch(/Safety\?[\s\S]*CHUNK 2[\s\S]*scaffold/);
    expect(buildSystemPrompt().endsWith(CACHE_TO_HERE)).toBe(true);
    expect(buildUserPrompt("Q", [chunk("a", "b")])).not.toContain(
      CACHE_TO_HERE,
    );
  });
});

it("tells operators when everyone, or every guest, has been stopped", () => {
  const row = (who: string, micros: number, micros_today: number) => ({
    who,
    micros,
    micros_today,
    calls: 1,
    input_tokens: 0,
    cached_tokens: 0,
  });
  expect(sharedLimitReached([row("site", 5, 5)])).toBeNull();
  expect(
    sharedLimitReached([row("guests", LIMITS.guests.day, LIMITS.guests.day)]),
  ).toEqual({ who: "guests", until: "tomorrow" });
  expect(sharedLimitReached([row("site", LIMITS.site.month, 0)])).toEqual({
    who: "site",
    until: "the 1st",
  });
  expect(refusalText(new Error("other"))).toBeNull();
  expect(refusalText(new Error(AI_STOPPED))).toBe(AI_STOPPED);
});
