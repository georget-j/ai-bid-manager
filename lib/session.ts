// What a session proves. Safe to import from middleware.

import type { CookieOptions } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";

/** Page scripts can't read the session, and it never travels unencrypted. */
export const SESSION_COOKIE: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
};

/** How long an admin's phone code lasts before they need another. */
const ADMIN_CODE_SECONDS = 24 * 60 * 60;

/** How long an emailed link lets someone set a password without the old one. */
const LINK_SECONDS = 15 * 60;

export interface Proof {
  /** They gave a code from their phone in this session. */
  strong: boolean;
  /** When, in seconds since 1970. */
  codeAt: number;
  /** When they came in by an emailed link, or 0. */
  linkAt: number;
}

/**
 * Reads the token's own claims. Only call this once `getUser()` has accepted the
 * same token, because nothing here checks its signature.
 */
export function readProof(token: string | undefined): Proof {
  const proof: Proof = { strong: false, codeAt: 0, linkAt: 0 };
  try {
    const part = (token ?? "").split(".")[1];
    const claims = JSON.parse(
      atob(part.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { aal?: string; amr?: Array<{ method: string; timestamp: number }> };
    proof.strong = claims.aal === "aal2";
    for (const { method, timestamp } of claims.amr ?? []) {
      if (method === "totp") {
        proof.codeAt = Math.max(proof.codeAt, timestamp);
      } else if (["otp", "recovery", "magiclink", "invite"].includes(method)) {
        proof.linkAt = Math.max(proof.linkAt, timestamp);
      }
    }
  } catch {
    // An unreadable token proves nothing.
  }
  return proof;
}

export function hasPhoneCode(user: Pick<User, "factors"> | null): boolean {
  return Boolean(user?.factors?.some((f) => f.status === "verified"));
}

/** They gave the password but still owe the code from their phone. */
export function owesCode(user: Pick<User, "factors">, proof: Proof): boolean {
  return hasPhoneCode(user) && !proof.strong;
}

const within = (at: number, seconds: number) =>
  at > 0 && Date.now() / 1000 - at < seconds;

export const adminCodeIsFresh = (proof: Proof) =>
  proof.strong && within(proof.codeAt, ADMIN_CODE_SECONDS);

export const cameByLink = (proof: Proof) => within(proof.linkAt, LINK_SECONDS);
