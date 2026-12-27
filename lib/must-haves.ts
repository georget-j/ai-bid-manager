// Whether the firm has what a tender says it must already have, worked out from
// what it told us on My business. The model reads what the tender asks for; the
// comparing is done here, so it is the same every time and changes as soon as the
// firm's details do.
//
// Say "falls short" only when the firm's own figures show it. Anything we don't
// know is for the firm to check, never a pass or a fail.

import {
  normaliseInsurance,
  type InsuranceLine,
  type ManufacturerApproval,
  type OrganisationProfileRow,
} from "@/lib/procurement/types";

export const MUST_HAVE_KINDS = [
  "public_liability",
  "employers_liability",
  "professional_indemnity",
  "turnover",
  "accreditation",
  "other",
] as const;

export type MustHaveKind = (typeof MUST_HAVE_KINDS)[number];

export interface MustHave {
  kind: MustHaveKind;
  /** The smallest cover or turnover they'll accept, in pounds. */
  amount: number | null;
  /** Certificates or memberships. Any one of them is enough. */
  names: string[];
  or_equivalent: boolean;
  /** They accept having it by the time the work starts. */
  can_get_later: boolean;
  /** A few plain words, such as "Three similar roofs in the last five years". */
  label: string;
}

export interface MustHaveRow {
  id: string;
  must_haves?: MustHave[] | null;
  must_answers?: Record<string, "yes" | "no"> | null;
}

export type MustHaveStatus = "short" | "later" | "check" | "meets";

export interface CheckedMustHave {
  key: string;
  /** The item in the tender it came from, where the firm's answer is kept. */
  questionId: string;
  /** The same thing asked for twice has the same group. */
  group: string;
  label: string;
  status: MustHaveStatus;
  detail: string | null;
  /** What the firm told us, when it has. */
  answer: "yes" | "no" | null;
}

type Answered = { answer: "yes" | "no"; key: string; questionId: string };

type Firm = Pick<
  OrganisationProfileRow,
  | "insurance"
  | "annual_turnover"
  | "accreditations"
  | "certifications"
  | "memberships"
  | "manufacturer_approvals"
>;

const COVER: Partial<Record<MustHaveKind, string>> = {
  public_liability: "public liability cover",
  employers_liability: "employers' liability cover",
  professional_indemnity: "professional indemnity cover",
};

/** "£10 million", "£750,000" */
export function pounds(amount: number): string {
  if (amount >= 1_000_000 && amount % 10_000 === 0) {
    return `£${amount / 1_000_000} million`;
  }
  return `£${amount.toLocaleString("en-GB")}`;
}

/** "ISO 9001:2015" and "iso9001" are the same thing. */
function plain(name: string): string {
  return name
    .toLowerCase()
    .replace(/:\s*(19|20)\d\d\b/g, "")
    .replace(/\biso\s*(?=\d)/g, "iso")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Schemes that carry the SSIP badge. */
const SSIP = ["chas", "safecontractor", "safe contractor", "smas", "acclaim"];

const NOT_HELD =
  /\b(?:expired|lapsed|pending|applied|applying|working towards?|not yet|in progress|due)\b/i;

function holds(held: string[], wanted: string): boolean {
  const words = plain(wanted).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  return held.some((h) => {
    const has = new Set(h.split(" "));
    if (words.every((w) => has.has(w))) return true;
    return (
      words.includes("ssip") && SSIP.some((s) => ` ${h} `.includes(` ${s} `))
    );
  });
}

/** Words in "Bauder approved installer" that don't say whose approval it is. */
const APPROVAL_WORDS = new Set(
  "approved approval certified certificate certification accredited accreditation authorised registered recognised trained installer installers contractor contractors applicator applicators partner manufacturer manufacturers scheme status by for of the a an or and to install roofing roof roofs system systems".split(
    " ",
  ),
);

/** The firm's approval that fits, when the tender names the manufacturer. */
function approvalFor(
  approvals: ManufacturerApproval[],
  wanted: string,
): ManufacturerApproval | undefined {
  const words = plain(wanted)
    .split(" ")
    .filter((w) => w && !APPROVAL_WORDS.has(w));
  if (words.length === 0) return undefined;
  return approvals.find((a) => {
    const maker = plain(a.manufacturer).split(" ");
    const has = new Set([...maker, ...plain(a.system ?? "").split(" ")]);
    return (
      maker.some((w) => !APPROVAL_WORDS.has(w) && words.includes(w)) &&
      words.every((w) => has.has(w))
    );
  });
}

function keyOf(m: MustHave, index: number): string {
  if (m.kind === "other") return `other|${index}`;
  if (m.kind === "accreditation") {
    return `accreditation|${m.names.map(plain).sort().join("/")}`;
  }
  return `${m.kind}|${m.amount ?? "any"}`;
}

function labelOf(m: MustHave): string {
  const amount = m.amount ? `${pounds(m.amount)} ` : "";
  const cover = COVER[m.kind];
  if (cover) {
    const label = `${amount}${cover}`;
    return label[0].toUpperCase() + label.slice(1);
  }
  if (m.kind === "turnover" && m.amount) {
    return `Turnover of at least ${pounds(m.amount)}`;
  }
  if (m.kind === "accreditation" && m.names.length > 0) {
    const names = m.names.join(" or ");
    return m.or_equivalent && !/equivalent|equal/i.test(names)
      ? `${names}, or equivalent`
      : names;
  }
  return m.label;
}

/** Must-haves in the same group are the same thing asked for twice. */
function groupOf(m: MustHave, key: string): string {
  if (m.kind === "other") return `other|${plain(m.label)}`;
  return m.kind === "accreditation" ? key : m.kind;
}

const GET_LATER = "They accept having it in place by the start of the work.";

type Verdict = Pick<CheckedMustHave, "status" | "detail">;

function judge(
  m: MustHave,
  firm: Firm | null,
  today: string,
  deadline: string | null,
): Verdict {
  const short = (detail: string): Verdict =>
    m.can_get_later
      ? {
          status: "later",
          detail: `${detail} ${GET_LATER}`,
        }
      : { status: "short", detail };

  if (COVER[m.kind]) {
    const cover = normaliseInsurance(firm?.insurance)?.[
      m.kind as InsuranceLine
    ];
    if (!cover?.amount) {
      return { status: "check", detail: "You haven't told us your cover." };
    }
    if (m.amount && cover.amount < m.amount) {
      return short(
        `They want ${pounds(m.amount)} and you have ${pounds(cover.amount)}.`,
      );
    }
    const ends = cover.expires_at?.slice(0, 10);
    if (ends && ends < today) {
      return {
        status: "check",
        detail: "The policy you gave us has run out. Have you renewed it?",
      };
    }
    if (ends && deadline && ends < deadline.slice(0, 10)) {
      return {
        status: "check",
        detail: "Your policy runs out before the deadline. Renew it in time.",
      };
    }
    return { status: "meets", detail: `You have ${pounds(cover.amount)}.` };
  }

  if (m.kind === "turnover") {
    const turnover = firm?.annual_turnover;
    if (!turnover) {
      return { status: "check", detail: "You haven't told us your turnover." };
    }
    if (!m.amount) {
      return { status: "check", detail: `Yours is ${pounds(turnover)}.` };
    }
    return turnover < m.amount
      ? short(`They want ${pounds(m.amount)} and yours is ${pounds(turnover)}.`)
      : { status: "meets", detail: `Yours is ${pounds(turnover)}.` };
  }

  if (m.kind === "accreditation" && m.names.length > 0) {
    const held = [
      ...(firm?.accreditations ?? []),
      ...(firm?.certifications ?? []),
      ...(firm?.memberships ?? []),
    ]
      .filter((h) => !NOT_HELD.test(h))
      .map(plain);
    if (m.names.some((n) => holds(held, n))) {
      return { status: "meets", detail: "It's in My business." };
    }
    const approvals = m.names.flatMap(
      (n) => approvalFor(firm?.manufacturer_approvals ?? [], n) ?? [],
    );
    const current = approvals.find(
      (a) => !a.expires_at || a.expires_at.slice(0, 10) >= today,
    );
    if (current) return { status: "meets", detail: "It's in My business." };
    return {
      status: "check",
      detail:
        approvals.length > 0
          ? "The approval you gave us has run out. Have you renewed it?"
          : "It isn't in My business.",
    };
  }
  return { status: "check", detail: null };
}

const ORDER: MustHaveStatus[] = ["short", "later", "check", "meets"];

/**
 * Everything the tender says the firm must have, worst news first. Null when the
 * tender hasn't been read for them, so the page says nothing instead of "all fine".
 */
export function checkMustHaves(
  rows: MustHaveRow[],
  firm: Firm | null,
  { today, deadline }: { today: string; deadline: string | null },
): CheckedMustHave[] | null {
  if (!rows.some((r) => Array.isArray(r.must_haves))) return null;

  const all = rows.flatMap((row) =>
    (row.must_haves ?? []).map((m, i) => ({ row, m, key: keyOf(m, i) })),
  );
  // The notice and the documents often repeat one another. When they ask for
  // different amounts, the higher one counts.
  const kept = new Map<string, (typeof all)[number]>();
  const answers = new Map<string, Answered>();
  for (const item of all) {
    const { m, row, key } = item;
    const group = groupOf(m, key);
    const same = kept.get(group);
    if (!same || (m.amount ?? 0) > (same.m.amount ?? 0)) kept.set(group, item);
    // Asked twice, answered once: the answer counts whichever one it was given on.
    const answer = row.must_answers?.[key];
    const asked = `${group}|${m.amount ?? "any"}`;
    if (answer && !answers.has(asked)) {
      answers.set(asked, { answer, key, questionId: row.id });
    }
  }

  return [...kept]
    .map(([group, { row, m, key }]): CheckedMustHave => {
      const given = answers.get(`${group}|${m.amount ?? "any"}`);
      const base = {
        key: given?.key ?? key,
        questionId: given?.questionId ?? row.id,
        group,
        label: labelOf(m),
      };
      const answer = given?.answer ?? null;
      if (answer === "yes") {
        return { ...base, answer, status: "meets", detail: "You said yes." };
      }
      if (answer === "no") {
        return {
          ...base,
          answer,
          status: m.can_get_later ? "later" : "short",
          detail: m.can_get_later
            ? `You said no. ${GET_LATER}`
            : "You said no.",
        };
      }
      const verdict = judge(m, firm, today, deadline);
      if (verdict.status === "check" && m.can_get_later) {
        verdict.detail = [verdict.detail, GET_LATER].filter(Boolean).join(" ");
      }
      return { ...base, answer, ...verdict };
    })
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
}

/** What one notice asks for, checked the same way. */
export function checkNotice(
  mustHaves: MustHave[],
  firm: Firm,
  when: { today: string; deadline: string | null },
): CheckedMustHave[] {
  return (
    checkMustHaves([{ id: "notice", must_haves: mustHaves }], firm, when) ?? []
  );
}

/** A requirement in these words wants more than "we have it". */
const WANTS_MORE =
  /\b(?:provide|describe|give|list|state|submit|attach|supply|enclose|include|details?|evidence|proof|cop(?:y|ies)|examples?|references?|demonstrate|show|how|explain|complete|name|which)\b/i;
const MAX_PLAIN_REQUIREMENT = 240;

/** What the buyer reads for a must-have the firm has. Null when it isn't plain. */
function statementFor(m: MustHave): string | null {
  const cover = COVER[m.kind];
  if (cover) {
    return m.amount
      ? `We hold ${cover} of at least ${pounds(m.amount)}.`
      : `We hold ${cover}.`;
  }
  if (m.kind === "turnover") {
    return m.amount
      ? `Our annual turnover is at least ${pounds(m.amount)}.`
      : null;
  }
  const label = m.label.trim().replace(/[.\s]+$/, "");
  return label ? `We confirm that we meet this requirement: ${label}.` : null;
}

/** The reply to a requirement that only asks the firm to have something. */
export function requirementStatement(row: {
  question_text: string;
  must_haves?: MustHave[] | null;
}): string | null {
  const wanted = row.must_haves ?? [];
  if (
    wanted.length === 0 ||
    row.question_text.length > MAX_PLAIN_REQUIREMENT ||
    WANTS_MORE.test(row.question_text)
  ) {
    return null;
  }
  const lines = wanted.map(statementFor);
  return lines.includes(null) ? null : [...new Set(lines)].join(" ");
}

/** Does the firm have everything this one asks for? */
export function meetsAll(row: MustHaveRow, items: CheckedMustHave[]): boolean {
  const met = new Set(
    items.filter((i) => i.status === "meets").map((i) => i.group),
  );
  const wanted = row.must_haves ?? [];
  return (
    wanted.length > 0 &&
    wanted.every((m, i) => met.has(groupOf(m, keyOf(m, i))))
  );
}

/** "You meet 3 of 9 must-haves. 1 falls short. 5 to check." */
export function mustHaveSummary(items: CheckedMustHave[]): string {
  const count = (s: MustHaveStatus) =>
    items.filter((i) => i.status === s).length;
  const [short, later, check] = [
    count("short"),
    count("later"),
    count("check"),
  ];
  return [
    `You meet ${count("meets")} of ${items.length} must-have${items.length === 1 ? "" : "s"}.`,
    short && `${short} ${short === 1 ? "falls" : "fall"} short.`,
    later && `${later} to get before the work starts.`,
    check && `${check} to check.`,
  ]
    .filter(Boolean)
    .join(" ");
}
