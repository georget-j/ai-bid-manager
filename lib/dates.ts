// Pure date helpers safe to import from both server and client code.

const DAY_MS = 86_400_000;

/**
 * Whole days until an ISO timestamp, rounded up — the deadline maths used across
 * the app: negative = past, 0 = due today (within the next 24h), 1 = tomorrow.
 * Accepts an optional `now` so callers (and tests) can pin the clock.
 */
export function daysUntil(
  iso: string,
  now: number | Date = Date.now(),
): number {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const days = Math.ceil((new Date(iso).getTime() - nowMs) / DAY_MS);
  return days === 0 ? 0 : days; // Math.ceil(-0.5) is -0 — normalise it
}

/**
 * Plain-English label for a `daysUntil` value, with correct pluralisation:
 * "Deadline passed" / "Due today" / "1 day left" / "12 days left".
 */
export function formatDaysLeft(days: number): string {
  if (days < 0) return "Deadline passed";
  if (days === 0) return "Due today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

/**
 * Sorts what can still be sent first, soonest at the top. Then what has no
 * deadline, then what has passed, latest first.
 */
export function byDeadline(
  a: string | null | undefined,
  b: string | null | undefined,
  now: number = Date.now(),
): number {
  const at = (iso: string | null | undefined) =>
    iso ? new Date(iso).getTime() : null;
  const group = (t: number | null) => (t === null ? 1 : t < now ? 2 : 0);
  const [ta, tb] = [at(a), at(b)];
  if (group(ta) !== group(tb)) return group(ta) - group(tb);
  if (ta === null || tb === null) return 0;
  return group(ta) === 2 ? tb - ta : ta - tb;
}
