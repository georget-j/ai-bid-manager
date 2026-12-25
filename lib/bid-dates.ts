// The dates that can knock a firm out before the deadline: site visits, booking
// one, and the last day for questions. Then, on a job it has won, the start, the
// finish and when it gets the money held back. Safe to import from server and
// client code.
//
// These are UK calendar days, not moments, so they are compared as "2027-01-12"
// text and never through a time zone.

/** Before the deadline. The only kinds read from a tender. */
export const DATE_KINDS = [
  "site_visit",
  "site_visit_booking",
  "questions",
  "other",
] as const;

/** On a job the firm has won. The firm types these from its contract. */
export const JOB_DATE_KINDS = [
  "start",
  "finish",
  "defects_end",
  "retention",
] as const;

export const ALL_DATE_KINDS = [...DATE_KINDS, ...JOB_DATE_KINDS] as const;

export type DateKind = (typeof ALL_DATE_KINDS)[number];

export const KIND_LABELS: Record<DateKind, string> = {
  site_visit: "Site visit",
  site_visit_booking: "Book the site visit",
  questions: "Last day for questions",
  other: "Something else",
  start: "Start on site",
  finish: "Finish",
  defects_end: "Defects period ends",
  retention: "Money held back is due",
};

export interface BidDate {
  id: string;
  opportunity_id: string;
  kind: DateKind;
  label: string;
  /** Null when the buyer gives no date, such as "visits by arrangement". */
  on_date: string | null;
  end_date: string | null;
  /** "10:00" or "10:00:00", UK time. */
  at_time: string | null;
  must_attend: boolean;
  done_at: string | null;
  /** Pounds due, on money held back. */
  amount: number | null;
  source_text: string | null;
  source_document: string | null;
}

const DAY_MS = 86_400_000;

/** Today in the UK, whatever clock the server or phone runs on. */
export function ukDay(at: Date | number = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) {
    return false;
  }
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** "Tuesday 12 January", with the year when it isn't this one's. */
export function formatDay(day: string, today: string = ukDay()): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    // January is "next year" for most of the winter, so only far dates need it.
    year: Math.abs(daysBetween(today, day)) > 300 ? "numeric" : undefined,
  });
}

/** "10am", "2.30pm" */
export function formatTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 || 12;
  const minutes = m ? `.${String(m).padStart(2, "0")}` : "";
  return `${hour}${minutes}${h < 12 ? "am" : "pm"}`;
}

/** When it is, in full: "Tuesday 12 January, 10am". */
export function formatWhen(
  d: Pick<BidDate, "on_date" | "end_date" | "at_time">,
  today: string = ukDay(),
): string {
  if (!d.on_date) return "No date given";
  const last = d.end_date && d.end_date > d.on_date ? d.end_date : null;
  const days = last
    ? `${formatDay(d.on_date, today)} to ${formatDay(last, today)}`
    : formatDay(d.on_date, today);
  return d.at_time ? `${days}, ${formatTime(d.at_time)}` : days;
}

function lastDay(d: Pick<BidDate, "on_date" | "end_date">): string | null {
  return d.end_date && d.on_date && d.end_date > d.on_date
    ? d.end_date
    : d.on_date;
}

export function hasPassed(
  d: Pick<BidDate, "on_date" | "end_date">,
  today: string = ukDay(),
): boolean {
  const last = lastDay(d);
  return last !== null && last < today;
}

/** The day to act by: the first day, or the last once it has begun. */
function dueDay(d: BidDate, today: string): string | null {
  return d.on_date && d.on_date < today ? lastDay(d) : d.on_date;
}

/** "today", "tomorrow", "in 5 days", "passed" */
export function formatAway(day: string, today: string = ukDay()): string {
  const days = daysBetween(today, day);
  if (days < 0) return "passed";
  if (days === 0) return "today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

/** What's still to do first, soonest at the top. Then undated, passed and done. */
export function sortDates(dates: BidDate[], today: string = ukDay()) {
  const group = (d: BidDate) =>
    d.done_at ? 3 : hasPassed(d, today) ? 2 : d.on_date ? 0 : 1;
  const key = (d: BidDate) =>
    `${dueDay(d, today) ?? ""} ${d.at_time ?? "99"} ${ALL_DATE_KINDS.indexOf(d.kind)}`;
  return [...dates].sort(
    (a, b) => group(a) - group(b) || key(a).localeCompare(key(b)),
  );
}

/**
 * The firm has been on a visit. Buyers who give several days nearly always want
 * one of them, so the rest stop asking for attention.
 */
export function hasVisited(dates: BidDate[]): boolean {
  return dates.some((d) => d.kind === "site_visit" && d.done_at);
}

export interface NextDate {
  label: string;
  /** Null when it is a visit the firm must go to and has to arrange. */
  day: string | null;
  days: number | null;
}

/** The next thing to do on a bid before its deadline, or null. */
export function nextDate(
  dates: BidDate[],
  today: string = ukDay(),
): NextDate | null {
  const visited = hasVisited(dates);
  const left = sortDates(dates, today).filter(
    (d) =>
      !isJobDate(d) &&
      !d.done_at &&
      !hasPassed(d, today) &&
      !(visited && d.kind === "site_visit"),
  );
  const dated = left.find((d) => d.on_date);
  if (dated) {
    const day = dueDay(dated, today)!;
    return { label: dated.label, day, days: daysBetween(today, day) };
  }
  const toArrange = left.find((d) => d.must_attend);
  return toArrange ? { label: toArrange.label, day: null, days: null } : null;
}

/** "Site visit in 5 days (Tuesday 12 January)" */
export function formatNext(next: NextDate, today: string = ukDay()): string {
  if (next.day === null) return `${next.label}: no date yet`;
  return `${next.label} ${formatAway(next.day, today)} (${formatDay(next.day, today)})`;
}

// ── On a job the firm has won ────────────────────────────────────────────────

export function isJobDate(d: Pick<BidDate, "kind">): boolean {
  return (JOB_DATE_KINDS as readonly DateKind[]).includes(d.kind);
}

/** "£4,500" */
export function formatPounds(amount: number): string {
  return `£${Number(amount).toLocaleString("en-GB", {
    minimumFractionDigits: Number(amount) % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/** What the date is for: "£4,500 held back is due" when the sum is known. */
export function dateLabel(
  d: Pick<BidDate, "kind" | "label" | "amount">,
): string {
  return d.kind === "retention" && d.amount
    ? `${formatPounds(d.amount)} held back is due`
    : d.label;
}

/** The dates that still matter once a bid is won. Visits and questions don't. */
export function datesOnceWon(
  dates: BidDate[],
  today: string = ukDay(),
): BidDate[] {
  return dates.filter(
    (d) =>
      isJobDate(d) ||
      // One read from the tender may be about the job, such as a school holiday.
      (d.kind === "other" && (!d.source_text || !hasPassed(d, today))),
  );
}

/** Money the firm hasn't said it has had, though the day has gone. */
export function isOwed(d: BidDate, today: string = ukDay()): boolean {
  return d.kind === "retention" && !d.done_at && hasPassed(d, today);
}

/** What comes next on a job the firm has won: money owed first, then the soonest. */
export function nextJobDate(
  dates: BidDate[],
  today: string = ukDay(),
): NextDate | null {
  const left = sortDates(datesOnceWon(dates, today), today).filter(
    (d) => d.on_date && !d.done_at,
  );
  const next =
    left.find((d) => isOwed(d, today)) ??
    left.find((d) => !hasPassed(d, today));
  if (!next) return null;
  const day = dueDay(next, today)!;
  return { label: dateLabel(next), day, days: daysBetween(today, day) };
}

/** "Finish in 5 days (Tuesday 12 January)", or that money is late. */
export function formatNextJobDate(
  next: NextDate,
  today: string = ukDay(),
): string {
  return next.day && next.days !== null && next.days < 0
    ? `${next.label.replace(" is due", " was due")} on ${formatDay(next.day, today)}. Have you been paid?`
    : formatNext(next, today);
}

/** The same day some months on, or the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)))
    .toISOString()
    .slice(0, 10);
}

/** When to look at a bid next: its next date, or its deadline if that's first. */
export function nextMoment(
  deadline: string | null | undefined,
  next: NextDate | null,
): string | null {
  // The end of the day, so a date that is today still counts as to come.
  const at = next?.day ? `${next.day}T23:59:59.000Z` : null;
  if (!deadline || !at) return deadline ?? at;
  return Date.parse(at) < Date.parse(deadline) ? at : deadline;
}

// ── Reading them from a tender ───────────────────────────────────────────────

/** A date as the model reads it, before it is checked. */
export interface ReadDate {
  kind: (typeof DATE_KINDS)[number];
  label: string;
  date: string | null;
  end_date: string | null;
  time: string | null;
  must_attend: boolean;
  quote: string;
}

export type TenderDate = Omit<
  BidDate,
  "id" | "opportunity_id" | "done_at" | "amount"
> & {
  tender_key: string;
};

/**
 * Checks what the model read. A date only counts when the words it came from hold
 * that day of the month, so a made-up one is dropped.
 */
export function toTenderDate(
  read: ReadDate,
  document: string | null,
): TenderDate | null {
  const quote = read.quote.trim();
  const inQuote = (day: string) =>
    new RegExp(`(?<!\\d)0?${Number(day.slice(8))}(?!\\d)`).test(quote);
  const on = isDay(read.date) && inQuote(read.date) ? read.date : null;
  // Only a visit is worth showing without a date: the firm has to arrange it.
  if (!on && (read.date || read.kind !== "site_visit")) return null;
  const end =
    on && isDay(read.end_date) && read.end_date > on && inQuote(read.end_date)
      ? read.end_date
      : null;
  const time =
    on && read.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(read.time)
      ? read.time
      : null;
  return {
    kind: read.kind,
    label:
      read.kind === "other"
        ? read.label.trim() || "Date to keep"
        : KIND_LABELS[read.kind],
    on_date: on,
    end_date: end,
    at_time: time,
    // A booking or a question is a deadline, not something to go to.
    must_attend:
      read.must_attend && (read.kind === "site_visit" || read.kind === "other"),
    source_text: quote || null,
    source_document: document,
    tender_key: [read.kind, on ?? "none", read.kind === "other" ? time : null]
      .filter(Boolean)
      .join("|"),
  };
}

/**
 * One row for each date, though the notice and the documents often both give it.
 * When they differ on whether a visit is a must, the stricter one counts.
 */
export function mergeTenderDates(dates: TenderDate[]): TenderDate[] {
  const byKey = new Map<string, TenderDate>();
  for (const d of dates) {
    const same = byKey.get(d.tender_key);
    if (!same) {
      byKey.set(d.tender_key, { ...d });
      continue;
    }
    if (d.must_attend && !same.must_attend) {
      same.must_attend = true;
      same.source_text = d.source_text;
      same.source_document = d.source_document;
    }
    same.at_time ??= d.at_time;
    same.end_date ??= d.end_date;
  }
  const undated = byKey.get("site_visit|none");
  const visits = [...byKey.values()].filter(
    (d) => d.kind === "site_visit" && d.on_date,
  );
  if (undated && visits.length > 0) {
    byKey.delete(undated.tender_key);
    if (undated.must_attend) visits.forEach((v) => (v.must_attend = true));
  }
  return [...byKey.values()];
}

export interface SavedTenderDate {
  id: string;
  tender_key: string | null;
  edited: boolean;
  hidden: boolean;
  done_at: string | null;
}

/** What to write when a tender is read again. The firm's own changes always stay. */
export function planDates(
  saved: SavedTenderDate[],
  read: TenderDate[],
  /** False when some of the tender couldn't be read, so nothing is taken off. */
  readAll: boolean,
): {
  insert: TenderDate[];
  update: Array<{ id: string; fields: TenderDate }>;
  deleteIds: string[];
} {
  const byKey = new Map(
    saved.flatMap((s) => (s.tender_key ? [[s.tender_key, s] as const] : [])),
  );
  const insert: TenderDate[] = [];
  const update: Array<{ id: string; fields: TenderDate }> = [];
  for (const fields of read) {
    const same = byKey.get(fields.tender_key);
    byKey.delete(fields.tender_key);
    if (!same) insert.push(fields);
    else if (!same.edited && !same.hidden) update.push({ id: same.id, fields });
  }
  const deleteIds = readAll
    ? [...byKey.values()]
        .filter((s) => !s.edited && !s.hidden && !s.done_at)
        .map((s) => s.id)
    : [];
  return { insert, update, deleteIds };
}

/** The days a won job runs over, when they can't be in that order. Or null. */
export function jobOrderProblem(
  dates: Array<{ kind: string; on_date?: string | null }>,
): string | null {
  const days = (kind: string) =>
    dates
      .flatMap((d) => (d.kind === kind && d.on_date ? [d.on_date] : []))
      .sort();
  const start = days("start")[0];
  const finish = days("finish").at(-1);
  const defects = days("defects_end").at(-1);
  if (start && finish && finish < start) {
    return "The finish is before the start. Check both dates.";
  }
  const over = finish ?? start;
  if (over && defects && defects < over) {
    return `The defects period ends before the job ${finish ? "finishes" : "starts"}. Check both dates.`;
  }
  return null;
}
