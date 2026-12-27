import { NextResponse } from "next/server";

// OpenAI refuses every call once the account runs out of credit, a spending limit is
// reached, or the key stops working. Trying again can't help: a person has
// to put it right on OpenAI's site. lib/openai.ts swaps OpenAI's answer for ours, so
// its billing message never reaches a page.

export type StopReason = "credit" | "limit" | "key";

/** Shown to roofers. */
export const AI_STOPPED =
  "Our AI help isn't working at the moment. It's a problem at our end, so trying again now won't fix it. Please come back later. The rest of the site still works, and anything you've saved is safe.";

const CODE = "ai_stopped";

const BILLING =
  "https://platform.openai.com/settings/organization/billing/overview";
const LIMITS = "https://platform.openai.com/settings/organization/limits";
const KEYS = "https://platform.openai.com/api-keys";

/**
 * Why OpenAI refused, or null if it's an ordinary error. Being asked to slow down is
 * also a 429, but clears by itself.
 */
export function whyStopped(
  status: number,
  body: unknown,
): { reason: StopReason; fixUrl: string } | null {
  if (status === 401) return { reason: "key", fixUrl: KEYS };
  if (status !== 429 && status !== 403) return null;

  const error = (body as { error?: Record<string, unknown> } | null)?.error;
  const code = String(error?.code ?? "");
  const message = String(error?.message ?? "");
  // The account, the project and the key can each have a limit.
  if (/_limit_exceeded$/.test(code) && code !== "rate_limit_exceeded") {
    // The message usually links to the very page the limit is on.
    const link = message.match(
      /https:\/\/platform\.openai\.com\/[^\s"<>]+/,
    )?.[0];
    return { reason: "limit", fixUrl: link?.replace(/[.,)]+$/, "") ?? LIMITS };
  }
  if (
    error?.type === "insufficient_quota" ||
    ["insufficient_quota", "billing_not_active"].includes(code)
  ) {
    return { reason: "credit", fixUrl: BILLING };
  }
  return null;
}

/** What our code sees instead of OpenAI's refusal. A 402 isn't retried. */
export function stoppedResponse(): Response {
  return Response.json(
    { error: { message: AI_STOPPED, type: CODE, code: CODE, param: null } },
    { status: 402 },
  );
}

/** Whether an error, or what caused it, was OpenAI refusing us. */
export function isAiStopped(err: unknown): boolean {
  for (let e = err, depth = 0; e && depth < 5; depth++) {
    const { code, message, cause } = e as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (code === CODE || String(message ?? "").includes(AI_STOPPED)) {
      return true;
    }
    e = cause;
  }
  return false;
}

/** What to tell the person. Never an error's own words, which can be OpenAI's. */
export function aiErrorText(err: unknown, otherwise: string): string {
  return isAiStopped(err) ? AI_STOPPED : otherwise;
}

/** The same, as a response. */
export function aiErrorResponse(
  err: unknown,
  otherwise: string,
  status = 500,
): NextResponse {
  return NextResponse.json(
    { error: aiErrorText(err, otherwise) },
    { status: isAiStopped(err) ? 503 : status },
  );
}
