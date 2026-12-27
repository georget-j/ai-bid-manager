import { createHash } from "crypto";

export const PASSWORD_MIN = 12;
/** Supabase stores bcrypt hashes, which ignore anything past 72 bytes. */
const PASSWORD_MAX_BYTES = 72;

/**
 * Whether this password is in a list of ones already stolen from other sites.
 * Only the first five characters of its hash leave the server, so the list's
 * owner can't tell what it is. See https://haveibeenpwned.com/API/v3.
 */
async function isStolen(password: string): Promise<boolean> {
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const res = await fetch(
      `https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`,
      { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(2500) },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // Padding rows have a count of 0.
    return (await res.text())
      .split("\n")
      .some((row) => row.startsWith(hash.slice(5)) && !/:0\s*$/.test(row));
  } catch (error) {
    // Their site being down shouldn't stop anyone signing up.
    console.error("[password] stolen password check failed:", error);
    return false;
  }
}

/** What's wrong with a new password, in words for the person, or null. */
export async function passwordProblem(
  password: unknown,
  email: string,
): Promise<string | null> {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) {
    return `Use at least ${PASSWORD_MIN} characters. Three random words work well.`;
  }
  if (Buffer.byteLength(password) > PASSWORD_MAX_BYTES) {
    return "That password is too long. Use 70 characters or fewer.";
  }
  const name = email.split("@")[0].toLowerCase();
  if (
    new Set(password).size < 5 ||
    (name.length > 3 && password.toLowerCase().includes(name))
  ) {
    return "That password is too easy to guess. Three random words work well.";
  }
  if (await isStolen(password)) {
    return "That password has been stolen from another site before, so it isn't safe. Choose a different one.";
  }
  return null;
}
