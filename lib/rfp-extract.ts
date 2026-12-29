import * as z from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { CACHE_TO_HERE } from "./ai-cache";
import { cleanLimits, limitPassages } from "./answer-limits";
import { DATE_KINDS, ukDay, type ReadDate } from "./bid-dates";
import { MUST_HAVE_KINDS, type MustHave } from "./must-haves";
import { openai, CHAT_MODEL } from "./openai";

export const RFP_TOPICS = [
  "security_compliance",
  "legal",
  "pricing",
  "technical",
  "engineering",
  "commercial",
  "implementation",
  "support",
  "general",
] as const;

export type RFPTopic = (typeof RFP_TOPICS)[number];

// Topics that are always treated as high-risk regardless of question content
const HIGH_RISK_TOPICS = new Set<RFPTopic>([
  "security_compliance",
  "legal",
  "pricing",
]);

const QuestionSchema = z.object({
  id: z.number(),
  section: z.string(),
  text: z.string(),
  topic: z.enum(RFP_TOPICS),
  risk_level: z.enum(["high", "medium", "low"]),
  question_class: z.enum(["question", "requirement", "guidance"]),
  word_limit: z
    .number()
    .nullable()
    .describe("maximum in WORDS, else null. Never a page or side count"),
  page_limit: z
    .number()
    .nullable()
    .describe("maximum in pages or sides of A4, such as 2 or 1.5, else null"),
  char_limit: z
    .number()
    .nullable()
    .describe("maximum in characters, else null"),
  weighting: z
    .string()
    .nullable()
    .describe(
      'what it counts for, in the buyer\'s figures, such as "15%" or "10 marks", else null',
    ),
  mandatory: z
    .boolean()
    .describe(
      "true only if the tender marks this as mandatory / pass-fail / minimum / essential / 'must'",
    ),
  priority: z
    .enum(["high", "medium", "low"])
    .describe(
      "how much this item matters to winning the bid: high = mandatory/pass-fail or heavily weighted / core scored criteria; medium = standard scored question; low = minor, administrative, or guidance",
    ),
});

const ExtractedQuestionsSchema = z.object({
  questions: z.array(QuestionSchema),
});

const MustHaveSchema = z.object({
  kind: z.enum(MUST_HAVE_KINDS),
  amount: z
    .number()
    .nullable()
    .describe("smallest cover or turnover accepted, in pounds, else null"),
  names: z
    .array(z.string())
    .describe("for accreditation: the names, any one of which is enough"),
  or_equivalent: z.boolean(),
  can_get_later: z
    .boolean()
    .describe(
      "true only if the tender says a bidder without it may promise to have it before the contract starts",
    ),
  label: z.string().describe("what is needed, in at most 12 plain words"),
});

const TenderSchema = z.object({
  questions: z.array(
    QuestionSchema.extend({ must_haves: z.array(MustHaveSchema) }),
  ),
  dates: z.array(
    z.object({
      kind: z.enum(DATE_KINDS),
      label: z.string().describe("what happens, in at most 8 plain words"),
      date: z.string().nullable().describe("YYYY-MM-DD, or null if not given"),
      end_date: z
        .string()
        .nullable()
        .describe("the last day if it runs over several, as YYYY-MM-DD"),
      time: z.string().nullable().describe("24-hour HH:MM, else null"),
      must_attend: z.boolean(),
      quote: z.string().describe("the sentence it came from, word for word"),
    }),
  ),
});

export type ExtractedQuestion = {
  id: number;
  section: string;
  text: string;
  topic: RFPTopic;
  risk_level: "high" | "medium" | "low";
  question_class: "question" | "requirement" | "guidance";
  word_limit: number | null;
  // Missing on forms saved before these were read.
  page_limit?: number | null;
  char_limit?: number | null;
  weighting?: string | null;
  mandatory: boolean;
  priority: "high" | "medium" | "low";
  /** What the firm must already have. Not read from grants. */
  must_haves?: MustHave[];
};

export interface ExtractedTender {
  questions: ExtractedQuestion[];
  dates: ReadDate[];
}

const GRANT_FORMAT = zodResponseFormat(
  ExtractedQuestionsSchema,
  "rfp_questions",
);
const TENDER_FORMAT = zodResponseFormat(TenderSchema, "tender");

export interface ExtractQuestionsOptions {
  /**
   * "tender" (default) — analyse a buyer's RFP/ITT that a VENDOR responds to.
   * "grant" — analyse a funder's grant material that an APPLICANT responds to:
   * application-form questions, assessment criteria, required sections, word limits.
   * Tender behaviour is unchanged when mode is absent.
   */
  mode?: "tender" | "grant";
  /** Limits and weightings set in the tender's other files. See limitPassages. */
  rules?: string;
  /** When bids close, so a date written without its year gets the right one. */
  deadline?: string | null;
}

const GRANT_SYSTEM_PROMPT = `You are a grant application analyzer. Extract every question, requirement, and assessment criterion that an APPLICANT must respond to when applying for this grant. Prioritise the funder's ACTUAL application-form questions and required sections (e.g. "Describe your project", "What difference will the funding make?") over background prose, and capture assessment criteria the funder will score against.

For each item provide:
- id: sequential integer starting at 1
- section: the form section or category it belongs to (e.g. "About your project", "Eligibility", "Budget & costs") — use the funder's own section names where stated
- text: the complete, self-contained question or requirement, in the funder's wording where possible
- topic: classify into one of: security_compliance, legal, pricing, technical, engineering, commercial, implementation, support, general
  (use pricing for budget/costs/match-funding items; use engineering for software build, API, integration, and architecture requirements)
- risk_level: high (involves legal, contractual, financial, or security commitments), medium (operational or delivery claims), low (factual or general)
- question_class: classify as one of:
    "question"     — open-ended, requires a prose answer (e.g. "Describe your project…", "Tell us about the need…", "How will you measure impact?")
    "requirement"  — specific factual confirmation or value (e.g. "Confirm your organisation is UK-registered", "State your total project cost", "Provide your charity number")
    "guidance"     — informational context, no answer needed (e.g. "Note: answers must be under 500 words", "You will need your accounts to hand", section instructions)
- word_limit, page_limit, char_limit: the longest the answer may be, in the unit the text uses. "Maximum 500 words" is word_limit 500. "2 sides of A4" is page_limit 2. "2,000 characters" is char_limit 2000. Never convert one to another. Null for the others
- weighting: what the item counts for in the scoring, as stated, such as "15%" or "10 marks". If one figure covers several questions, say so: "20% across questions 1 to 3". Figures only for this item: the share for price goes on the item that asks for prices, not on forms or certificates. Null if none is given
  Limits and weightings are often set apart from the questions, in a table, a list or the instructions. Match them by number, letter or title and put them on the question they belong to. If one limit applies to every answer, put it on every question
- mandatory: true ONLY when the funder frames this as mandatory — i.e. a pass/fail eligibility gate, a required field/section, or uses "must"/"shall"/"required". Use false for desirable, optional, "should", or items that are only weighted/scored. Guidance items are never mandatory.
- priority: how much this item matters to a successful application. "high" = mandatory/eligibility items or heavily weighted / core assessed criteria; "medium" = standard assessed questions; "low" = minor, administrative, or guidance items. Mandatory items are always "high"; guidance is always "low".

Include guidance items so the funder's instructions are visible alongside the questions they relate to.
Skip pure preamble, navigation text, cover pages, and table-of-contents entries.`;

/** Characters sent to the model at once. Longer documents go in several parts. */
const PART_CHARS = 30_000;
/** Repeated between parts, so a question on the boundary is whole in one. */
const PART_OVERLAP = 1_000;
const MAX_PARTS = 12;

/** The most of one document that gets read. About 120 pages. */
export const MAX_DOCUMENT_CHARS =
  MAX_PARTS * (PART_CHARS - PART_OVERLAP) + PART_OVERLAP;

export function splitForExtraction(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  while (parts.length < MAX_PARTS) {
    let end = Math.min(start + PART_CHARS, text.length);
    if (end < text.length) {
      const lineEnd = text.lastIndexOf("\n", end);
      if (lineEnd > end - PART_OVERLAP) end = lineEnd;
    }
    parts.push(text.slice(start, end));
    if (end >= text.length) break;
    start = end - PART_OVERLAP;
  }
  return parts;
}

export async function extractRFPQuestions(
  documentText: string,
  options: ExtractQuestionsOptions = {},
): Promise<ExtractedQuestion[]> {
  return (await extractTender(documentText, options)).questions;
}

/** What the buyer asks for, and the dates to keep before the deadline. */
export async function extractTender(
  documentText: string,
  options: ExtractQuestionsOptions = {},
): Promise<ExtractedTender> {
  const safeText = documentText
    .replace(/\0/g, "")
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F]/g, " ");

  const texts = splitForExtraction(safeText);
  // A long file is read in parts, and the scoring table is only in one of them.
  const rules = [
    options.rules,
    texts.length > 1 ? limitPassages(safeText) : null,
  ]
    .filter(Boolean)
    .join("\n…\n");
  const parts = await Promise.all(
    texts.map((part) => extractPart(part, { ...options, rules })),
  );
  if (parts.length === 1) return parts[0];

  const seen = new Set<string>();
  const questions = parts
    .flatMap((p) => p.questions)
    .filter((q) => {
      const key = q.text.trim().toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((q, i) => ({ ...q, id: i + 1 }));
  return { questions, dates: parts.flatMap((p) => p.dates) };
}

const spoken = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** How much of an item, in runs of three words, is in the text word for word. */
function shareIn(item: string[], text: string[]): number {
  const runs = (words: string[]) =>
    words.slice(2).map((_, i) => words.slice(i, i + 3).join(" "));
  const has = new Set(runs(text));
  const wanted = runs(item);
  return wanted.filter((run) => has.has(run)).length / (wanted.length || 1);
}

/**
 * The model is told not to make items from the limits set in the tender's other
 * files, and sometimes does. Those get the wrong file's name, and repeat what is
 * read from the right one. An item is left out only when its words are clearly
 * theirs and not this file's.
 */
export function isFromRules(
  item: string,
  ownText: string,
  rules: string,
): boolean {
  const words = spoken(item);
  const theirs = shareIn(words, spoken(rules));
  return theirs >= 0.6 && theirs - shareIn(words, spoken(ownText)) >= 0.4;
}

/** On an early notice the model can report "No specific questions…" as an item. */
function saysNothingFound(text: string): boolean {
  return /^(?:there (?:are|is|were) )?no (?:[\w-]+ ){0,2}(?:questions?|requirements?|(?:[\w-]+ )?criteria)\b/i.test(
    text.trim(),
  );
}

/**
 * "Answer every question below" is an instruction, but the model sometimes calls it a
 * question, and the firm then gets a second set of answers under it. Only when that is
 * all it says: anything after it could be something to answer.
 */
export function onlyPointsToQuestions(text: string): boolean {
  return /^(?:(?:please|bidders|tenderers|contractors|suppliers|you|must|shall|should|are required to|need to)\s+)*(?:answer|complete|respond to|reply to)\s+(?:all|every|each)(?:\s+(?:of|the|one|\d+|two|three|four|five|six|seven|eight|nine|ten|quality|technical|scored|written|following))*\s+(?:questions?|sections?)(?:\s+(?:below|above|that follow|in (?:full|this (?:section|document|form)|the (?:spaces?|boxes) provided)))*(?:,?\s+using the headings (?:given|below|provided))?[\s.:]*$/i.test(
    text.trim(),
  );
}

async function extractPart(
  documentText: string,
  options: ExtractQuestionsOptions = {},
): Promise<ExtractedTender> {
  const grantMode = options.mode === "grant";
  const calendar = grantMode
    ? ""
    : `\n\nToday is ${ukDay()}.${options.deadline ? ` Bids close on ${ukDay(new Date(options.deadline))}.` : ""}`;
  const rules = options.rules
    ? `\n\nLimits and weightings found elsewhere in the same tender. Use them only to fill in word_limit, page_limit, char_limit and weighting for the questions above. Never make an item from this part:\n\n${options.rules}`
    : "";

  const completion = await openai.chat.completions.parse({
    model: CHAT_MODEL,
    reasoning_effort: "low",
    messages: [
      {
        role: "system",
        content: grantMode
          ? GRANT_SYSTEM_PROMPT + CACHE_TO_HERE
          : `You are an RFP document analyzer. Extract all questions, requirements, and evaluation criteria that a vendor must respond to.

For each item provide:
- id: sequential integer starting at 1
- section: the section or category it belongs to (e.g. "Technical Requirements", "Security & Compliance")
- text: the complete, self-contained question or requirement
- topic: classify into one of: security_compliance, legal, pricing, technical, engineering, commercial, implementation, support, general
  (use engineering for software build, API, integration, and architecture requirements)
- risk_level: high (involves legal, contractual, financial, or security commitments), medium (operational or product claims), low (factual or general)
- question_class: classify as one of:
    "question"     — open-ended, requires a prose answer (e.g. "Describe your approach to…", "Provide evidence of…", "How would you…")
    "requirement"  — specific factual confirmation or value (e.g. "Confirm you hold ISO 27001", "State your day rate", "Do you have capacity for X?")
    "guidance"     — informational context, no answer needed (e.g. "Note: all responses must be under 500 words", "Use the provided templates", section instructions)
- word_limit, page_limit, char_limit: the longest the answer may be, in the unit the text uses. "Maximum 500 words" is word_limit 500. "2 sides of A4" is page_limit 2. "2,000 characters" is char_limit 2000. Never convert one to another. Null for the others
- weighting: what the item counts for in the scoring, as stated, such as "15%" or "10 marks". If one figure covers several questions, say so: "20% across questions 1 to 3". Figures only for this item: the share for price goes on the item that asks for prices, not on forms or certificates. Null if none is given
  Limits and weightings are often set apart from the questions, in a table, a list or the instructions. Match them by number, letter or title and put them on the question they belong to. If one limit applies to every answer, put it on every question
- mandatory: true ONLY when the tender frames this as mandatory — i.e. a pass/fail gate, minimum/essential requirement, exclusion criterion, or uses "must"/"shall"/"required". Use false for desirable, optional, "should", or items that are only weighted/scored. Guidance items are never mandatory.
- priority: how much this item matters to winning the bid. "high" = mandatory/pass-fail items or heavily weighted / core scored criteria; "medium" = standard scored questions; "low" = minor, administrative, or guidance items. Mandatory items are always "high"; guidance is always "low".

- must_haves: what the bidder must ALREADY have or be to stay in the running, where falling short means rejection. Usually an empty list. Things to write, price, fill in, sign, send or do on the job are never must-haves, and nor is anything only scored or "desirable". Give each separate thing its own entry: £10 million of public and employers' liability is two.
    kind: public_liability, employers_liability, professional_indemnity, turnover, accreditation (a named certificate, scheme, membership or manufacturer approval), or other (such as similar past jobs or years of trading). Any other kind of insurance is "other"
    amount: only a figure the text gives. "Twice the contract value" has no figure, so null
    names: short names, such as "CHAS" or "ISO 9001". Put several in one entry only when any one of them will do. When all are needed, make an entry for each. Empty for other kinds
    label: for example "Three similar roofs in the last five years"

Smaller tenders often have no numbered questions. They list what to send instead, such as a company overview, references, a method statement, a programme, a priced schedule, insurance certificates or a specification for each part of the works. Make each of those its own item, and keep the detail the buyer asks for in "text". Use question_class "question" where the bidder has to write something, and "requirement" for forms, prices, certificates and confirmations.
An item is something the bidder has to write, price, send or confirm. A description of the works, the site or how bids are scored is not an item. If it matters to an answer, put the detail in that item's text.
Where a form only has boxes for prices, names, dates, signatures or a declaration, make one requirement for the whole form that says what it covers. Do not list its boxes.
Only list what this text asks for, in its own terms. Many notices just describe the works and ask for nothing: return an empty list for those, never an item saying that nothing was found. Never add requirements that tenders usually have.
When one sentence or list asks for several things, make each its own item. List each thing once. Tenders often end with a list of what to submit that repeats earlier sections: if you already have an item for the methodology, timeline, prices or specifications, do not add the short version from that list.
Put how, where and when to submit (portal or email address, passwords, file names, deadline) in guidance items, with the exact details.

Include guidance items so buyers' instructions are visible alongside the questions they relate to.
Skip pure preamble, cover pages, and table-of-contents entries.

Separately, list in "dates" what the bidder has to do or go to BEFORE the bid deadline: visiting the site (site_visit), booking that visit (site_visit_booking), sending in questions (questions), and anything else with a date, such as registering interest or a bidders' briefing (other). Leave out the bid deadline, when the buyer will reply or decide, interviews, and every date after bids close, such as the start of the work.
- List a site visit with a null date when the buyer wants one but gives no date, for example "by arrangement". Every other kind needs a date
- must_attend: true only when a bidder who doesn't go is ruled out, or the text says it is mandatory, compulsory or required
- Several days to choose from are one entry each. A run of days is one entry with end_date
- Work out a missing year from today's date and the closing date${CACHE_TO_HERE}`,
      },
      {
        role: "user",
        content: grantMode
          ? `Extract everything an applicant must respond to from this grant material:\n\n${documentText}${rules}`
          : `Extract all vendor requirements from this RFP:\n\n${documentText}${rules}${calendar}`,
      },
    ],
    response_format: grantMode ? GRANT_FORMAT : TENDER_FORMAT,
  });

  const parsed = completion.choices[0]?.message?.parsed;
  if (!parsed) throw new Error("Failed to extract questions from document");

  // Enforce high risk for sensitive topics; guidance items are always low risk
  // and never mandatory.
  const questions = (parsed.questions as ExtractedQuestion[])
    .filter((q) => !saysNothingFound(q.text))
    .filter(
      (q) =>
        !options.rules || !isFromRules(q.text, documentText, options.rules),
    )
    .map((q) =>
      onlyPointsToQuestions(q.text)
        ? { ...q, question_class: "guidance" as const }
        : q,
    )
    .map((q) => {
      const mandatory = q.question_class === "guidance" ? false : q.mandatory;
      // Keep priority coherent with the other signals: mandatory ⇒ high,
      // guidance ⇒ low, otherwise trust the model.
      const priority: "high" | "medium" | "low" = mandatory
        ? "high"
        : q.question_class === "guidance"
          ? "low"
          : q.priority;
      return {
        ...q,
        ...cleanLimits(q),
        weighting:
          q.question_class === "guidance" ? null : q.weighting?.trim() || null,
        risk_level:
          q.question_class === "guidance"
            ? "low"
            : HIGH_RISK_TOPICS.has(q.topic)
              ? "high"
              : q.risk_level,
        mandatory,
        priority,
        ...(!grantMode && { must_haves: q.must_haves ?? [] }),
      };
    });
  return {
    questions,
    dates: ("dates" in parsed && (parsed.dates as ReadDate[])) || [],
  };
}
