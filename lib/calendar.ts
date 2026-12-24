// A calendar file for one bid, so the firm's own phone does the reminding.

import {
  dateLabel,
  hasPassed,
  hasVisited,
  ukDay,
  type BidDate,
} from "@/lib/bid-dates";

/** Commas, semicolons, backslashes and new lines mean something in this format. */
function text(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/([,;])/g, "\\$1")
    .replace(/\r?\n/g, "\\n");
}

/** Lines can be 75 bytes long. The rest goes on the next, after a space. */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 74) {
      out.push(current);
      current = " ";
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  return [...out, current].join("\r\n");
}

const stamp = (at: Date) =>
  at.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

const compact = (day: string) => day.replace(/-/g, "");

function dayAfter(day: string): string {
  return new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
}

/** The moment a UK clock shows this time. */
export function ukMoment(day: string, time: string): Date {
  const asUtc = new Date(`${day}T${time.slice(0, 5)}:00Z`);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(asUtc),
  );
  // An hour ahead in summer, and the same in winter.
  const ahead = (hour - asUtc.getUTCHours() + 24) % 24;
  return new Date(asUtc.getTime() - ahead * 3_600_000);
}

function event(
  uid: string,
  when: string[],
  title: string,
  notes: string,
  alarm: string,
  now: Date,
): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@rooftenders`,
    `DTSTAMP:${stamp(now)}`,
    ...when,
    `SUMMARY:${text(title)}`,
    `DESCRIPTION:${text(notes)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${text(title)}`,
    `TRIGGER:${alarm}`,
    "END:VALARM",
    "END:VEVENT",
  ];
}

/** Every date still to come, and the deadline, each with a reminder the day before. */
export function bidCalendar(
  bid: {
    id: string;
    title: string;
    deadline: string | null;
    url: string;
    dates: BidDate[];
  },
  now: Date = new Date(),
): string {
  const today = ukDay(now);
  const visited = hasVisited(bid.dates);
  const events = bid.dates.flatMap((d) => {
    if (visited && d.kind === "site_visit") return [];
    if (!d.on_date || d.done_at || hasPassed(d, today)) return [];
    const timed = d.at_time && !d.end_date;
    const when = timed
      ? [
          `DTSTART:${stamp(ukMoment(d.on_date, d.at_time!))}`,
          d.kind === "site_visit" ? "DURATION:PT1H" : "DURATION:PT15M",
        ]
      : [
          `DTSTART;VALUE=DATE:${compact(d.on_date)}`,
          `DTEND;VALUE=DATE:${compact(dayAfter(d.end_date ?? d.on_date))}`,
        ];
    const notes = [
      d.must_attend ? "You must do this to stay in the running." : null,
      d.source_text ? `The buyer says: ${d.source_text}` : null,
      bid.url,
    ];
    return event(
      d.id,
      when,
      `${dateLabel(d)}: ${bid.title}`,
      notes.filter(Boolean).join("\n"),
      // An all-day date starts at midnight, so this is 9am the day before.
      timed ? "-P1D" : "-PT15H",
      now,
    );
  });
  if (bid.deadline && Date.parse(bid.deadline) > now.getTime()) {
    events.push(
      ...event(
        `${bid.id}-deadline`,
        [`DTSTART:${stamp(new Date(bid.deadline))}`, "DURATION:PT15M"],
        `Send your bid: ${bid.title}`,
        bid.url,
        "-P1D",
        now,
      ),
    );
  }
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//RoofTenders//Bid dates//EN",
      ...events,
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
