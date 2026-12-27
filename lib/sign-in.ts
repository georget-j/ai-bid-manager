// Steps the sign-in routes share.

import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getOrCreateOrgForUser } from "./org";
import { tooManyTries } from "./rate-limit";
import { getServerSupabase } from "./supabase-server";
import { getServiceSupabase } from "./supabase-service";

export const problem = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });

/** A tidy email address, or null. */
export function readEmail(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email) ? email : null;
}

export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object"
    ? (body as Record<string, unknown>)
    : {};
}

/** Starts a session in this browser. */
export async function startSession(
  email: string,
  password: string,
): Promise<{ user: User } | { error: "wrong" | "busy" }> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) {
    const busy = !error || error.status === 429 || (error.status ?? 500) >= 500;
    if (busy) console.error("[sign-in]", error?.message);
    return { error: busy ? "busy" : "wrong" };
  }
  await getOrCreateOrgForUser(data.user.id, email).catch((err) =>
    console.error("[sign-in] org provision failed:", err),
  );
  return { user: data.user };
}

export const BUSY = "Sign-in is busy. Wait a minute, then try again.";

/**
 * Sets the password, signs every device out, and signs this one in with it.
 * Anyone who had got in, or was handed the guest session, is put out too.
 */
export async function setPasswordAndSignIn(
  userId: string,
  email: string,
  password: string,
): Promise<{ user: User } | { changed: boolean }> {
  const { error } = await getServiceSupabase().auth.admin.updateUserById(
    userId,
    { password },
  );
  if (error) {
    console.error("[sign-in] password not set:", error.message);
    return { changed: false };
  }
  const started = await startSession(email, password);
  if ("error" in started) return { changed: true };
  await (await getServerSupabase()).auth.signOut({ scope: "others" });
  return started;
}

/**
 * Asks for the password again before a change to the account, so a phone left
 * unlocked isn't enough. Returns what to answer if it's wrong.
 */
export async function confirmPassword(
  user: User,
  password: unknown,
): Promise<NextResponse | null> {
  const limited = await tooManyTries(["confirm_password", user.id]);
  if (limited) return limited;
  if (typeof password !== "string" || !password) {
    return problem("Enter your password.");
  }
  // A separate client, so this doesn't replace the session in the browser.
  const check = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error } = await check.auth.signInWithPassword({
    email: user.email!,
    password,
  });
  if (error) {
    return error.status === 429 || (error.status ?? 500) >= 500
      ? problem(BUSY, 503)
      : problem("That isn't your password.", 403);
  }
  await check.auth.signOut({ scope: "local" });
  return null;
}
