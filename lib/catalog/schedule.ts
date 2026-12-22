const MINUTE = 60_000;
const MAX_BACKOFF_MINUTES = 12 * 60;

export interface RunOutcome {
  /** The walk reached the end of its window. */
  complete: boolean;
  /** The run hit an error, other than being asked to slow down. */
  failed: boolean;
}

/**
 * When to read a source again. A walk with more to read is due at once. A failing
 * source is retried after 30 minutes, then an hour, doubling up to 12 hours.
 */
export function nextDueAt(
  now: Date,
  cadenceMinutes: number,
  failuresBefore: number,
  outcome: RunOutcome,
): Date {
  let minutes = 0;
  if (outcome.failed) {
    minutes = Math.min(30 * 2 ** failuresBefore, MAX_BACKOFF_MINUTES);
  } else if (outcome.complete) {
    minutes = cadenceMinutes;
  }
  return new Date(now.getTime() + minutes * MINUTE);
}
