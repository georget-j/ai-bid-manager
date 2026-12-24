// One recovery code for each account. It stands in for a forgotten password or a
// lost phone, never both, and works once. It's the way back in while the site
// sends no emails.

import { createHash, randomInt } from "crypto";
import { getServiceSupabase } from "./supabase-service";

// No I, L, O or U, which are easily misread.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 20;

export function newCode(): string {
  const all = Array.from(
    { length: LENGTH },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join("");
  return all.match(/.{5}/g)!.join("-");
}

/** Forgives spaces, dashes, small letters and the usual misreadings. */
export function tidyCode(typed: unknown): string | null {
  if (typeof typed !== "string") return null;
  const code = typed
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return code.length === LENGTH ? code : null;
}

// The code is 100 random bits, so a plain hash can't be worked backwards.
const hashOf = (code: string) =>
  createHash("sha256").update(tidyCode(code)!).digest("hex");

/** Replaces any code they had. The only time it can be shown. */
export async function issueRecoveryCode(
  userId: string,
  email: string,
): Promise<string> {
  const code = newCode();
  const { error } = await getServiceSupabase()
    .from("account_recovery")
    .upsert({
      user_id: userId,
      email,
      code_hash: hashOf(code),
      created_at: new Date().toISOString(),
    });
  if (error) throw new Error(`Recovery code not saved: ${error.message}`);
  return code;
}

/** Uses up the code. Returns whose it was, or null if it's wrong. */
export async function spendRecoveryCode(
  whose: { email: string } | { user_id: string },
  typed: unknown,
): Promise<string | null> {
  const code = tidyCode(typed);
  if (!code) return null;
  const { data, error } = await getServiceSupabase()
    .from("account_recovery")
    .delete()
    .match({ ...whose, code_hash: hashOf(code) })
    .select("user_id");
  if (error) throw new Error(`Recovery code not checked: ${error.message}`);
  return data?.[0]?.user_id ?? null;
}

/** When their code was made, or null if they have none. */
export async function recoveryCodeDate(userId: string): Promise<string | null> {
  const { data } = await getServiceSupabase()
    .from("account_recovery")
    .select("created_at")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.created_at ?? null;
}
