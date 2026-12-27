import { NextResponse } from "next/server";

// OpenAI refuses every call once the account runs out of credit, a spending limit is
// reached, or the key stops working. Trying again can't help: a person has
// to put it right on OpenAI's site. lib/openai.ts swaps OpenAI's answer for ours, so
// its billing message never reaches a page.

export type StopReason = "credit" | "limit" | "key";

/** Shown to roofers. */
export const AI_STOPPED =
  "Our AI help isn't working at the moment. It's a problem at our end, so trying again now won't fix it. Please come back later. The rest of the site still works, and anything you've saved is safe.";

const SAFE = "Anything you've saved is safe.";
const BY_HAND =
  "You can still write answers yourself, and anything you've saved is safe.";

/** Shown when one of our own limits is reached. See lib/ai-usage.ts. */
export const USED_UP = {
  firmDay: `You've used all of today's AI help. It starts again tomorrow. ${BY_HAND}`,
  firmMonth: `You've used all of this month's AI help. It starts again on the 1st. ${BY_HAND}`,
  guest: `You've used all the AI help you can have without an account. Create a free account to carry on. ${SAFE}`,
  guests: `A lot of people are trying our AI help just now. Create a free account to carry on, or come back tomorrow. ${SAFE}`,
  site: `Our AI help has reached its limit for now. It's a limit at our end, not yours, so please try again later. ${BY_HAND}`,
} as const;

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

/** What our code sees instead of an answer. A 402 isn't retried. */
export function stoppedResponse(message: string = AI_STOPPED): Response {
  return Response.json(
    { error: { message, type: CODE, code: CODE, param: null } },
    { status: 402 },
  );
}

const REFUSALS: string[] = [AI_STOPPED, ...Object.values(USED_UP)];

/**
 * What to tell the person if an error, or what caused it, was OpenAI or one of our own
 * limits refusing the call. Null for any other error.
 */
export function refusalText(err: unknown): string | null {
  for (let e = err, depth = 0; e && depth < 5; depth++) {
    const { code, message, cause } = e as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    const said = REFUSALS.find((text) => String(message ?? "").includes(text));
    if (said || code === CODE) return said ?? AI_STOPPED;
    e = cause;
  }
  return null;
}

/** Whether every other call would be refused too. */
export const isAiStopped = (err: unknown) => refusalText(err) !== null;

/** What to tell the person. Never an error's own words, which can be OpenAI's. */
export function aiErrorText(err: unknown, otherwise: string): string {
  return refusalText(err) ?? otherwise;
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
