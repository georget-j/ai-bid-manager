/** "£250k", "£1.5m" or "£2bn", for lists where the exact figure isn't needed. */
export function shortPounds(n: number): string {
  // Up to one decimal place, and none when it would be zero.
  const upTo = (size: number) => Number((n / size).toFixed(1));
  if (upTo(1_000_000_000) >= 1) return `£${upTo(1_000_000_000)}bn`;
  if (upTo(1_000_000) >= 1) return `£${upTo(1_000_000)}m`;
  if (n >= 1_000) return `£${Math.round(n / 1_000)}k`;
  return `£${Math.round(n)}`;
}
