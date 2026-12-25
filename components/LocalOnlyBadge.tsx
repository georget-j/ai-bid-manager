/** On a job in a list that only firms from one area can bid for. */
export function LocalOnlyBadge({ place }: { place?: string | null }) {
  if (!place) return null;
  return <span className="badge warn">Only firms in {place}</span>;
}
