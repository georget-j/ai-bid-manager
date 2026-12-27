import { execSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";

// One row of ai_status, updated the way Postgres would.
const row = vi.hoisted(() => ({}) as Record<string, string | null>);
const send = vi.hoisted(() => vi.fn(async () => ({ error: null })));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: () => ({
      update(change: Record<string, string | null>) {
        const tests: Array<() => boolean> = [];
        const run = () => {
          const hit = tests.every((t) => t());
          if (hit) Object.assign(row, change);
          return { data: hit ? [{ id: "openai" }] : [], error: null };
        };
        const query = {
          eq: () => query,
          is: (c: string, v: null) => (tests.push(() => row[c] === v), query),
          lt: (c: string, v: string) => (
            tests.push(() => row[c] !== null && row[c]! < v),
            query
          ),
          select: () => query,
          then: (ok: (r: unknown) => unknown) =>
            Promise.resolve(run()).then(ok),
        };
        return query;
      },
    }),
  }),
}));

import { aiFetch } from "@/lib/ai-status";
import {
  AI_STOPPED,
  aiErrorResponse,
  isAiStopped,
  whyStopped,
} from "@/lib/ai-stopped";
import { unreadable } from "@/lib/tender-docs";

const NO_CREDIT = {
  error: {
    message:
      "You have no credits remaining. Add credits at https://platform.openai.com/settings/organization/billing/.",
    type: "insufficient_quota",
    code: "credit_balance_exhausted",
  },
};
const OVER_LIMIT = {
  error: {
    message:
      "Your project has reached its configured enforced spend limit. See https://platform.openai.com/settings/proj_abc123/limits.",
    type: "insufficient_quota",
    code: "project_spend_limit_exceeded",
  },
};
const SLOW_DOWN = {
  error: {
    message: "Rate limit reached for requests",
    type: "requests",
    code: "rate_limit_exceeded",
  },
};

const answers = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status })),
  );
const ask = () =>
  new OpenAI({ apiKey: "x", fetch: aiFetch }).chat.completions.create(
    { model: "m", messages: [] },
    { maxRetries: 2 },
  );

beforeEach(() => {
  Object.assign(row, {
    stopped_at: null,
    last_failed_at: null,
    reason: null,
    fix_url: null,
  });
  send.mockClear();
  vi.stubEnv("RESEND_API_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("whyStopped", () => {
  it("knows no credit, the project's limit and a bad key apart", () => {
    expect(whyStopped(429, NO_CREDIT)?.reason).toBe("credit");
    expect(whyStopped(429, OVER_LIMIT)).toEqual({
      reason: "limit",
      fixUrl: "https://platform.openai.com/settings/proj_abc123/limits",
    });
    expect(whyStopped(401, null)?.reason).toBe("key");
  });

  it("knows the account's and the key's own limits too", () => {
    const refusal = (code: string, message = "") =>
      whyStopped(429, {
        error: { type: "insufficient_quota", code, message },
      });
    expect(
      refusal(
        "api_key_spend_limit_exceeded",
        "Update your limit at https://platform.openai.com/goto/api-keys/key_a?target_org_id=org-b&target_project_id=proj_c.",
      ),
    ).toEqual({
      reason: "limit",
      fixUrl:
        "https://platform.openai.com/goto/api-keys/key_a?target_org_id=org-b&target_project_id=proj_c",
    });
    expect(refusal("organization_spend_limit_exceeded")?.reason).toBe("limit");
    expect(refusal("organization_usage_limit_exceeded")?.reason).toBe("limit");
  });

  it("leaves errors that clear by themselves alone", () => {
    expect(whyStopped(429, SLOW_DOWN)).toBeNull();
    expect(whyStopped(429, null)).toBeNull();
    expect(whyStopped(500, NO_CREDIT)).toBeNull();
  });
});

describe("aiFetch", () => {
  it("swaps OpenAI's billing message for ours, without retrying", async () => {
    answers(429, OVER_LIMIT);
    const err = await ask().catch((e) => e);
    expect(isAiStopped(err)).toBe(true);
    expect(String(err.message)).not.toMatch(/openai|spend/i);
    expect(fetch).toHaveBeenCalledTimes(1);

    const res = aiErrorResponse(err, "Try again.");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: AI_STOPPED });
  });

  it("does the same for the AI SDK", async () => {
    answers(429, NO_CREDIT);
    const model = createOpenAI({ apiKey: "x", fetch: aiFetch })("m");
    const err = await generateText({ model, prompt: "Hi" }).catch((e) => e);
    expect(isAiStopped(err)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps when it began, and the latest reason", async () => {
    answers(429, NO_CREDIT);
    await ask().catch(() => {});
    const began = row.stopped_at;
    expect(began).toBeTruthy();
    answers(429, OVER_LIMIT);
    await ask().catch(() => {});
    expect(row).toMatchObject({ stopped_at: began, reason: "limit" });
  });

  it("emails the admins once for each stoppage, if email is connected", async () => {
    vi.stubEnv("RESEND_API_KEY", "x");
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    answers(429, NO_CREDIT);
    await ask().catch(() => {});
    await ask().catch(() => {});
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("clears once a later call works", async () => {
    row.stopped_at = row.last_failed_at = "2026-01-01T00:00:00.000Z";
    answers(200, { choices: [] });
    await ask();
    expect(row.stopped_at).toBeNull();
  });

  it("passes other errors on untouched", async () => {
    answers(400, { error: { message: "Bad", code: "bad" } });
    const err = await ask().catch((e) => e);
    expect(isAiStopped(err)).toBe(false);
    expect(row.stopped_at).toBeNull();
  });
});

it("doesn't call a photo damaged when the AI couldn't read it", () => {
  expect(unreadable("cert.jpg", new Error(AI_STOPPED))).toBe(AI_STOPPED);
});

it("has one OpenAI client, so no call misses aiFetch", () => {
  const files = execSync(
    'grep -rlE "new OpenAI\\(|createOpenAI\\(" app lib components',
    { encoding: "utf8" },
  );
  expect(files.trim().split("\n")).toEqual(["lib/openai.ts"]);
});
