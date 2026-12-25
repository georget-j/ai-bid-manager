// Sharing a bid between colleagues: who writes each answer and who signs them off.
// A firm of one never sees any of it. Safe to import from server and browser.

export interface Teammate {
  id: string;
  name: string;
}

/** The people on a bid. Null, not this, when the firm is one person. */
export interface BidTeam {
  /** The signed-in person's id. */
  me: string;
  people: Teammate[];
  /** Signs answers off before they can be sent. Null when nobody has to. */
  checker: string | null;
  canChangeChecker: boolean;
}

/** What sharing a bid adds to each of its questions. */
export interface TeamFields {
  assigned_to?: string | null;
  signed_off_by?: string | null;
  signed_off_at?: string | null;
  sent_back_note?: string | null;
}

interface TeamRow extends TeamFields {
  answer_status: string;
}

/**
 * Accounts hold an email and no name, so "priya.shah@" becomes "Priya Shah". Two
 * people who would look the same keep their whole address.
 */
export function namePeople(
  rows: Array<{ user_id: string; email: string }>,
): Teammate[] {
  const short = (email: string) =>
    email
      .split("@")[0]
      .split(/[._+-]+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(" ") || email;
  const names = rows.map((r) => short(r.email));
  return rows.map((r, i) => ({
    id: r.user_id,
    name: names.filter((n) => n === names[i]).length > 1 ? r.email : names[i],
  }));
}

/** "you", a colleague's name, or null when it's nobody still in the firm. */
export function nameOf(
  team: BidTeam | null,
  id: string | null | undefined,
): string | null {
  if (!team || !id) return null;
  if (id === team.me) return "you";
  return team.people.find((p) => p.id === id)?.name ?? null;
}

/** Done, but the person checking this bid hasn't signed it off. */
export function needsSignOff(
  q: TeamRow,
  checker: string | null | undefined,
): boolean {
  return Boolean(checker) && q.answer_status === "approved" && !q.signed_off_at;
}

/** Where an answer has got to, when that is about a colleague. */
export function teamStatus(
  q: TeamRow,
  team: BidTeam | null,
): { label: string; color: string } | null {
  if (!team) return null;
  if (q.sent_back_note && q.answer_status !== "approved") {
    return { label: "Sent back", color: "var(--danger)" };
  }
  if (!team.checker || q.answer_status !== "approved") return null;
  if (!needsSignOff(q, team.checker)) {
    return { label: "Signed off", color: "var(--muted)" };
  }
  return team.checker === team.me
    ? { label: "For you to check", color: "var(--danger)" }
    : { label: "Being checked", color: "var(--ink-2)" };
}

/** "You have 3 answers to write and 2 to check", or null when there's nothing. */
export function tasksLine(toWrite: number, toCheck: number): string | null {
  const answers = (n: number) => `${n} answer${n === 1 ? "" : "s"}`;
  if (toWrite && toCheck) {
    return `You have ${answers(toWrite)} to write and ${toCheck} to check`;
  }
  if (toWrite) return `You have ${answers(toWrite)} to write`;
  if (toCheck) return `You have ${answers(toCheck)} to check`;
  return null;
}
