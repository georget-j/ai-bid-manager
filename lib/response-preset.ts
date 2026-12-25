// The roofing preset: the headings buyers ask roofers to write about, and what
// a good answer under each one covers. docs/ROOFING_PRESET.md says which tenders
// it was built from.
//
// It is used in two ways. A firm can start from it when the tender sets no
// questions of its own. And when the buyer does ask one of these things, in any
// words, the same points guide the draft and show on the question card.

import { describesRoofWork } from "@/lib/focus";
import type { QuestionFields } from "@/lib/opportunity-questions";
import { cpvPrefix } from "@/lib/procurement/cpv";
import { TRADES } from "@/lib/trades";

/** Marks questions that came from here and not from the buyer. */
export const PRESET_SOURCE = "Roofing preset";

/** Puts preset headings after anything pulled out of the tender. */
const PRESET_SORT_START = 1000;

export interface PresetSection {
  id: string;
  title: string;
  /** Reads as a heading in the Word file as well as a question to draft from. */
  question: string;
  /** What to cover, in the order to write it. */
  cover: string[];
  /** How to lay the answer out, where paragraphs aren't the clearest way. */
  layout?: string;
  /** A sensible length when the buyer sets no limit. */
  words: number;
  /** Words that name this topic in a buyer's question. */
  names: RegExp[];
  /** Words that often come up in it, but in other topics too. */
  hints: RegExp[];
}

export const ROOFING_PRESET: PresetSection[] = [
  {
    id: "introduction",
    title: "Why choose us",
    question: "An introduction to our business and why we suit this job",
    cover: [
      "What this roof means to the people under it, shown by one telling detail from the tender",
      "The two or three strongest reasons to pick this business for this job, each with its proof",
      "What it will be like to work with us, from the first day to handover",
      "A direct, friendly closing line",
    ],
    layout:
      "Write it as a short letter: three or four flowing paragraphs and nothing else. No sub-headings, though the example has them, and no lists. Leave out the greeting, the sign-off and any names at the end.",
    words: 200,
    names: [
      /\bexecutive summary/i,
      /\bcover(?:ing)? letter/i,
      /\bcompany overview/i,
      /\bintroduc(?:e|tion)\b/i,
    ],
    hints: [/\babout your (?:company|business|organisation)/i],
  },
  {
    id: "method",
    title: "Our approach to the work",
    question:
      "How we will carry out the roofing work, from access and strip-off to handover",
    cover: [
      "What the buyer needs, in one or two sentences, using the details of this roof",
      "Site set-up: access, scaffold and edge protection, deliveries and storage",
      "The work in order: strip-off, deck or timber checks, new covering, details, rainwater goods",
      "How the building stays watertight overnight and in bad weather",
      "What happens if hidden problems turn up, such as rotten timber, and who agrees the extra work",
    ],
    words: 500,
    names: [/\bmethod statement/i, /\bmethodology/i],
    hints: [
      /\bapproach\b/i,
      /\bhow (?:you|the works?) (?:will|would) (?:be )?(?:deliver|carr|undertak|complet)/i,
      /\btemporary (?:roof|works)/i,
      /\bstrip(?:ping)?\b/i,
      /\bscaffold/i,
      /\bwatertight|weather(?:proof|tight)/i,
    ],
  },
  {
    id: "experience",
    title: "Similar projects",
    question: "Similar roofing projects we have completed",
    cover: [
      "Two or three finished jobs close to this one in roof type, size, value and building use",
      "For each: client, address or area, dates, contract value and what we did",
      "A problem that came up and how we dealt with it",
      "The result: finished on time, on budget, defects, client feedback",
      "A referee the buyer can contact, once they have agreed",
    ],
    layout:
      "Give each project its own sub-heading that names the job and its best result. Put the client, value and length on one line under it, then tell the story: the problem, what we did, how it ended. When the source has a client's own words about a job, always give them in full, on their own line starting with '> ', with who said it.",
    words: 500,
    names: [
      /\bcase stud/i,
      /\btrack record/i,
      /\brefere(?:nce|e)s?\b/i,
      /\b(?:similar|comparable|previous) (?:\w+ )?(?:projects?|works?|contracts?|experience)/i,
    ],
    hints: [
      /\bcomparable\b/i,
      /\b(?:company|relevant) (?:history|experience)/i,
      /\bcontracts? delivered/i,
    ],
  },
  {
    id: "team",
    title: "Our team",
    question: "Who will run and carry out the work, and their qualifications",
    cover: [
      "The one person the buyer deals with, and who to go to if a problem isn't solved",
      "Who supervises on site each day, and their qualifications such as SMSTS, SSSTS or CSCS",
      "The roofers: how many, employed or subcontracted, and their training on this roof system",
      "Named subcontractors, what each one does and how we check them",
      "Cover for holidays and sickness",
    ],
    words: 400,
    names: [
      /\bpersonnel\b/i,
      /\bproject team/i,
      /\borgani[sz]ation(?:al)? chart|\borganogram/i,
      /\bCVs?\b/,
      /\bkey (?:staff|people)/i,
    ],
    hints: [
      /\bskill(?:s|ed)\b/i,
      /\bqualifications?\b/i,
      /\bsub-?contractors?\b/i,
      /\broles? and responsibilit/i,
      /\bstaff(?:ing)?\b/i,
      /\bescalation/i,
    ],
  },
  {
    id: "programme",
    title: "Programme",
    question: "Our programme for the work, with start, key stages and finish",
    cover: [
      "Lead-in time after the order, start date, and total weeks on site",
      "Key stages with dates: scaffold up, strip-off, covering, rainwater goods, inspection, scaffold down",
      "Materials with a long wait, and when we would order them",
      "Time allowed for bad weather, and how lost days are won back",
      "How and how often we report progress",
    ],
    layout:
      "Open with one or two sentences, then a table with the columns Stage, When and What happens. Then a short paragraph on weather and one on progress reports.",
    words: 400,
    names: [/\bprogramme\b(?! manager)/i, /\btimescales?\b/i, /\btimeline\b/i],
    hints: [
      /\bmilestones?\b/i,
      /\bstart date/i,
      /\bphasing\b/i,
      /\blead[- ](?:in|time)/i,
      /\bcritical path/i,
      /\bcomplet\w* (?:the )?works? (?:before|by)\b/i,
    ],
  },
  {
    id: "health-safety",
    title: "Health and safety",
    question: "How we will keep everyone safe during the roofing work",
    cover: [
      "Who is responsible for safety, and our accreditation such as CHAS or another SSIP scheme",
      "Working at height: scaffold design and inspection, edge protection, fragile roofs, falling materials",
      "The risks on this job, such as hot works, asbestos, lead and power lines, and the control for each",
      "The construction phase plan, risk assessments, inductions and toolbox talks",
      "Site checks: who does them, how often, and how accidents and near misses are reported",
    ],
    words: 500,
    names: [/\bsafety\b/i, /\bH&S\b/i, /\bRAMS\b/, /\bCDM\b/],
    hints: [
      /\brisk assessments?\b/i,
      /\bwork(?:ing)? at height/i,
      /\bconstruction phase plan/i,
      /\basbestos/i,
      /\baccidents?\b/i,
      /\bemergency procedures?/i,
    ],
  },
  {
    id: "quality",
    title: "Quality and handover",
    question: "How we will check the quality of the work and hand it over",
    cover: [
      "Who inspects the work, at which stages, and what they check before it is covered up",
      "Records: dated photos, checklists and test results the buyer can see",
      "The manufacturer's inspections, where the roof system needs them",
      "How defects are logged, put right and signed off before the scaffold comes down",
      "What the buyer receives at handover, such as certificates, guarantees and maintenance advice",
    ],
    words: 400,
    names: [
      /\bquality (?:control|assurance|management|plan|checks?|inspections?)/i,
      /\bright first time/i,
    ],
    hints: [
      /\b(?:high|good|required) (?:quality|standard)/i,
      /\bdefects?\b/i,
      /\bsnag/i,
      /\binspections?\b/i,
      /\bhand-?over\b/i,
      /\bISO ?9001/i,
      /\bworkmanship\b/i,
    ],
  },
  {
    id: "occupants",
    title: "Residents and building users",
    question:
      "How we will look after residents, building users and neighbours during the work",
    cover: [
      "Who is affected here, such as residents, pupils, visitors or shops",
      "Notice before work starts: how, how long before, and what it says",
      "A named person to contact, and how quickly we reply and deal with complaints",
      "Keeping entrances, fire exits and parking usable, with walkways protected from falling materials",
      "Noise, dust and working hours, and extra care for vulnerable people or children",
    ],
    words: 400,
    names: [
      /\b(?:residents?|tenants?|leaseholders?|occupiers?|occupants?)\b/i,
      /\bcustomer care\b/i,
      /\bsafeguarding/i,
    ],
    hints: [
      /\bbuilding users?/i,
      /\bneighbours?\b/i,
      /\bpupils?\b/i,
      /\bdisruption\b/i,
      /\bcomplaints?\b/i,
      /\bliaison\b/i,
      /\bcommunicat/i,
    ],
  },
  {
    id: "risks",
    title: "Project risks",
    question: "The main risks to this project and how we will manage them",
    cover: [
      "Four to six risks that are real for this roof, such as weather, hidden defects, access, late materials and nesting birds or bats",
      "For each: what it would affect, what we do to prevent it and what we do if it happens",
      "Who owns each risk",
    ],
    layout:
      "Open with one or two sentences, then a table with the columns Risk, How we prevent it, If it happens and Owner. Keep each cell under 25 words.",
    words: 400,
    names: [
      /\b(?:project|main|key|delivery) risks?\b/i,
      /\brisk (?:register|management)/i,
    ],
    hints: [/\brisks?\b(?! assessment)/i, /\bmitigat/i, /\bcontingenc/i],
  },
  {
    id: "environment",
    title: "Environment and waste",
    question:
      "How we will manage waste and reduce the effect on the environment",
    cover: [
      "What waste this job makes, and how it is separated, reused and recycled",
      "The licensed carrier, waste transfer notes, and how hazardous waste is handled",
      "Travel and deliveries: distance, fewer trips, local suppliers",
      "Materials with recycled content or a lower footprint, where the specification allows",
      "What we measure and report to the buyer",
    ],
    words: 300,
    names: [
      /\benvironment(?!al health)/i,
      /\bsustainab/i,
      /\bwaste\b/i,
      /\bcarbon\b/i,
    ],
    hints: [/\brecycl/i, /\bgreenhouse|net zero/i, /\bISO ?14001/i],
  },
  {
    id: "social-value",
    title: "Social value",
    question: "What we will do for the local area as part of this contract",
    cover: [
      "The buyer's own priorities, and which ones we can help with on a job this size",
      "Specific promises with a number and a date, such as apprentice weeks, local spend or school visits",
      "Who is responsible for each one",
      "How we prove it was done, and when we report it",
      "What we have already done elsewhere",
    ],
    layout:
      "Open with one or two sentences, then a table with the columns What we will do, How much and by when, and How we prove it.",
    words: 300,
    names: [/\bsocial value/i, /\bcommunity (?:value|benefits?)/i],
    hints: [
      /\bapprentic/i,
      /\blocal (?:employment|people|jobs|spend|suppl|econom)/i,
      /\bTOMs?\b/,
    ],
  },
  {
    id: "materials",
    title: "Roof system, guarantees and aftercare",
    question: "The roof system we will use, its guarantees and our aftercare",
    cover: [
      "The system or materials, the manufacturer, and how they meet the specification",
      "Our approval to install it, where the manufacturer runs a scheme",
      "The materials guarantee and our own workmanship guarantee: who gives each one, for how long and what it covers",
      "How to report a leak or defect afterwards, and how quickly we attend",
      "Simple maintenance the buyer needs to do to keep the guarantee",
    ],
    words: 400,
    names: [
      /\bguarantees?\b/i,
      /\bwarrant(?:y|ies)\b/i,
      /\bafter-?care\b/i,
      /\broof(?:ing)? (?:systems?|design)\b/i,
    ],
    hints: [
      /\bapproved installer/i,
      /\bcall-?out/i,
      /\bmaterials?\b/i,
      /\bmanufactur/i,
    ],
  },
];

const ROOFING_CPV = cpvPrefix(
  TRADES.find((t) => t.id === "roofing")!.cpvCodes[0],
);

/** Buyers often file roofing under a general code, so the title counts too. */
export function isRoofingTender(tender: {
  title: string;
  description?: string | null;
  cpv_codes?: string[] | null;
}): boolean {
  return (
    describesRoofWork(tender) ||
    /\b(?:re-?)?roof(?:s|ing|ed)?\b/i.test(tender.title) ||
    (tender.cpv_codes ?? []).some((code) => code.startsWith(ROOFING_CPV))
  );
}

const NAME_SCORE = 3;

/**
 * The heading a question is mostly about, or null when it fits none. When two
 * fit equally, the one the question mentions first.
 */
export function presetSectionFor(text: string): PresetSection | null {
  let best: PresetSection | null = null;
  let bestScore = 0;
  let bestAt = Infinity;
  for (const section of ROOFING_PRESET) {
    if (section.question === text) return section;
    const positions = (terms: RegExp[]) =>
      terms.map((term) => text.search(term)).filter((at) => at >= 0);
    const names = positions(section.names);
    const hints = positions(section.hints);
    const score = names.length * NAME_SCORE + hints.length;
    const at = Math.min(...names, ...hints);
    if (score > bestScore || (score === bestScore && at < bestAt)) {
      best = section;
      bestScore = score;
      bestAt = at;
    }
  }
  return best;
}

/** Shows the voice better than rules can. Another trade, so no fact fits a roof. */
const VOICE_EXAMPLE = `### The hall never misses a booking

Forty groups use your hall, and the toddlers arrive at nine. So we paint at the other end of the day: in at four, out by ten, floor dry and chairs back before anyone turns up.

Maria Osei runs the job. She painted for eleven years before she ran a team, and she still does the last coat on the doors herself, because doors are what people touch.

### If we find damp, you hear that day

Paint over damp lasts one winter. Maria checks every outside wall with a meter before a tin is opened, and sends you the readings. If a wall is wet, we stop there, carry on elsewhere and give you a price before anything is spent.`;

const MAX_TENDER_CHARS = 4_000;

/** The part of the drafting prompt that says how to build this answer. */
export function answerGuide(
  section: PresetSection,
  tender: {
    title: string;
    buyer_name?: string | null;
    description?: string | null;
  },
  limited?: boolean,
): string {
  const length = limited
    ? "Use most of the length the buyer allows, and never go over it."
    : `Aim for about ${section.words} words.`;
  return `The tender, in the buyer's words. Use it for facts about the job. It says nothing about the business.
"""
${[tender.title, tender.buyer_name, tender.description?.slice(0, MAX_TENDER_CHARS)].filter(Boolean).join("\n")}
"""

How strong answers on "${section.title}" are built. The question comes first: leave out any point it doesn't call for, and answer everything it asks that isn't listed here. Otherwise make the points the material supports, and pass over the rest without comment.
${section.cover.map((point) => `- ${point}`).join("\n")}

How it should sound:
- Like the person who runs the business talking to someone they want to work for: warm, sure of the craft, straight. The reader has a pile of these on the desk and should remember this one.
- Open on this heading's own subject, with its strongest point. ${
    section.id === "introduction"
      ? "Here that is the people under this roof, and what we do for them."
      : "The introduction has already said that the building is in use and what the job is, so don't say it again."
  } Don't repeat the tender back, or start with the history of the business.
- Be concrete. A small true detail from the source is worth more than any adjective. Where the source gives a reason for a habit, say it.
- Call the buyer "you" and the business "we". Use people's names once you have introduced them.
- Mix short sentences with longer ones. Don't start two sentences running with "We will". Use the present tense for how we always work, and "we will" for a promise on this job.
- Never use: ensure, robust, committed to, in line with, high quality, best practice, state of the art, site-specific, tailored, seamless, "our approach".
- Contractions are fine. No jokes, no exclamation marks, no boasts without proof.

This is the voice, from a painter bidding for a community hall. Match its rhythm and directness, and reuse none of its facts or phrases:
<example>
${VOICE_EXAMPLE}
</example>

How to lay it out:
- ${section.layout ?? "Use two to four sub-headings that each say something, so that someone who reads only those still gets the point, with one or two short paragraphs under each. Use a list where there are three or more parallel items."}
- The only marks allowed are "### " for a sub-heading, "- " for a list item, "**bold**" for a few key words, "> " for a real client quote, and a "|" table with a "| --- |" line under its header.
- Leave a blank line between blocks. Don't write the main heading again.

Rules:
- The response also has these headings: ${ROOFING_PRESET.filter(
    (s) => s !== section,
  )
    .map((s) => s.title)
    .join(
      ", ",
    )}. Someone reads them all in one sitting, so keep to what belongs under this one. Bring in a fact from another heading only where this answer fails without it, and then in a few words.
- Say who does it, when, and what proves it.
- These points are not facts about the business. Name a scheme, qualification, guarantee or past job only if the source material shows it.
- Where the answer would be weak without a fact or a promise that isn't in the source material, still write the sentence and put a short gap in it, such as "Our site supervisor is [ADD: name of the site supervisor]." Don't leave the whole answer empty because facts are missing, unless the question is only about past projects and there are none.
- Use a gap only for a fact the buyer would notice was missing, and three at most. Each one asks for one short fact, in words that make sense on their own, because the business sees only those words above an empty box. It sits inside a full sentence that can be left out without spoiling the answer, never a sentence or table cell of its own. Leave every smaller unknown out of the answer.
- Never use a gap to ask the business to confirm something the material already says, or something you have just written.
- Everything outside the gaps must read as the finished answer. Never tell the buyer that something is missing, not specified, or will be confirmed later, and never mention the source material.
- ${length}`;
}

/** Preset headings to add, skipping what the tender or the firm already covers. */
export function missingPresetQuestions(
  existing: Array<{ question_text: string; question_class: string }>,
): QuestionFields[] {
  const covered = new Set(
    existing
      .filter((q) => q.question_class === "question")
      .map((q) => presetSectionFor(q.question_text)?.id),
  );
  return ROOFING_PRESET.flatMap((section, i) =>
    covered.has(section.id)
      ? []
      : [
          {
            question_text: section.question,
            section_ref: section.title,
            question_type: "general",
            question_class: "question",
            word_limit: null,
            is_mandatory: false,
            priority: "medium",
            source_document: PRESET_SOURCE,
            source_document_id: null,
            sort_order: PRESET_SORT_START + i,
          },
        ],
  );
}
