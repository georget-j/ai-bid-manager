// Guests. Someone who looks round without an account gets a hidden one, so
// everything they do is private to them and can become their real account.

import { randomUUID } from "crypto";

const GUEST_EMAIL = /^guest-[0-9a-f-]{36}@ai-bid-manager\.vercel\.app$/;

/** Supabase needs an address on every account. This one belongs to nobody. */
export const newGuestEmail = () =>
  `guest-${randomUUID()}@ai-bid-manager.vercel.app`;

/** Our own domain, which nobody can sign up with. */
export const isReservedEmail = (email: string) =>
  email.endsWith("@ai-bid-manager.vercel.app");

/**
 * Told by the address, because only the server sets it. Never use
 * `user_metadata`: whoever holds the account can edit that.
 */
export function isGuest(
  user: { email?: string | null } | null | undefined,
): boolean {
  return GUEST_EMAIL.test(user?.email ?? "");
}
