// The safety plan for one job: a construction phase plan with its risk assessment
// and method statement, as statements the firm ticks.
//
// The firm works to this plan and can be held to it, so nothing here is ticked for
// it and no AI writes it. Never reuse or rename an id. Where the statements come
// from: docs/JOB_PAPERWORK.md. Safe to import from both server and client code.

import * as z from "zod";
import type { OwnJobKind } from "@/lib/own-jobs";

export const WORK_TYPES = [
  { id: "repair", label: "Small repair" },
  { id: "pitched", label: "Tiles or slates" },
  { id: "flat", label: "Flat roof" },
  { id: "gutters", label: "Gutters or fascias" },
  { id: "lead", label: "Lead or chimney" },
] as const;

export type WorkType = (typeof WORK_TYPES)[number]["id"];
const WORK_IDS = WORK_TYPES.map((w) => w.id) as [WorkType, ...WorkType[]];

export interface Statement {
  id: string;
  text: string;
}

export interface Danger {
  id: string;
  title: string;
  who: string;
  /** The kinds of work it usually comes with. "all" can't be marked as absent. */
  usual: "all" | WorkType[];
  controls: Statement[];
}

const EVERY: WorkType[] = [...WORK_IDS];

export const DANGERS: Danger[] = [
  {
    id: "edge",
    title: "Falling off the edge",
    who: "Us",
    usual: "all",
    controls: [
      {
        id: "edge-scaffold",
        text: "Scaffold with guard rails and toe boards at every edge we could fall from, front and back.",
      },
      {
        id: "edge-flat",
        text: "Double guard rail and toe board around the edge of the flat roof.",
      },
      {
        id: "edge-tower",
        text: "Tower or lifting platform, put up or driven by someone trained to do it.",
      },
      {
        id: "edge-short",
        text: "For a short repair only: a tied ladder to reach the roof, and a proper roof ladder hooked over the ridge.",
      },
      {
        id: "edge-harness",
        text: "Harness and line fixed to a point that will hold, used by trained people, with a way to rescue someone.",
      },
      {
        id: "edge-check",
        text: "Scaffold checked before we first use it, every seven days, and after bad weather, with the checks written down.",
      },
      {
        id: "edge-weather",
        text: "Nobody goes up, and everyone comes down, in high wind, ice, lightning or heavy rain.",
      },
    ],
  },
  {
    id: "through",
    title: "Falling through the roof",
    who: "Us",
    usual: EVERY,
    controls: [
      {
        id: "through-assume",
        text: "We treat the roof as fragile until someone competent has checked it will hold us.",
      },
      {
        id: "through-lights",
        text: "Rooflights and holes covered or fenced off. Covers are fixed down and marked.",
      },
      {
        id: "through-boards",
        text: "Boards or staging to spread our weight, with guard rails.",
      },
      {
        id: "through-below",
        text: "Work from a platform underneath where we can.",
      },
      {
        id: "through-net",
        text: "Safety nets close under the roof, put up by trained riggers.",
      },
    ],
  },
  {
    id: "ladders",
    title: "Ladders slipping",
    who: "Us",
    usual: EVERY,
    controls: [
      {
        id: "ladders-tied",
        text: "Ladders tied so they can’t slip, on firm level ground, one out for every four up.",
      },
      {
        id: "ladders-above",
        text: "Ladders reach at least a metre above where we step off.",
      },
      {
        id: "ladders-rest",
        text: "Never rested on plastic gutters or glass.",
      },
      {
        id: "ladders-check",
        text: "Looked over before use each day. Damaged ones don’t go up.",
      },
    ],
  },
  {
    id: "falling",
    title: "Things falling on people below",
    who: "Us, the customer, neighbours and passers-by",
    usual: EVERY,
    controls: [
      {
        id: "falling-area",
        text: "Area below fenced or taped off, with signs.",
      },
      {
        id: "falling-boards",
        text: "Toe boards, brick guards or netting on the scaffold.",
      },
      {
        id: "falling-chute",
        text: "Nothing thrown down. Waste goes down a chute, a hoist or by hand.",
      },
      {
        id: "falling-way",
        text: "A safe way in and out for people using the building, covered if it passes under the work.",
      },
      {
        id: "falling-hats",
        text: "Hard hats worn by everyone below the work.",
      },
    ],
  },
  {
    id: "asbestos",
    title: "Asbestos",
    who: "Us and anyone in the building",
    usual: EVERY,
    controls: [
      {
        id: "asbestos-ask",
        text: "We’ve asked the customer what they know, and seen the asbestos survey if there is one.",
      },
      {
        id: "asbestos-survey",
        text: "Anything we’re going to disturb that could contain asbestos is surveyed or tested first.",
      },
      {
        id: "asbestos-stop",
        text: "If we find something that could be asbestos, we stop, keep people away and get it checked.",
      },
      {
        id: "asbestos-people",
        text: "Any asbestos is removed only by people trained for it, or licensed where the law says so.",
      },
    ],
  },
  {
    id: "fire",
    title: "Fire from torches and hot work",
    who: "Us and everyone in the building",
    usual: ["flat", "lead"],
    controls: [
      {
        id: "fire-none",
        text: "No naked flame on this job. We’re using cold-applied, self-adhesive or mechanically fixed materials.",
      },
      {
        id: "fire-permit",
        text: "A hot work permit before anyone lights a torch.",
      },
      {
        id: "fire-look",
        text: "We look for timber, insulation, vents and gaps that could catch, and don’t use a torch near them.",
      },
      {
        id: "fire-extinguisher",
        text: "An extinguisher in date and within reach, and someone who can use it.",
      },
      {
        id: "fire-gas",
        text: "Gas bottles upright, outdoors and turned off when not in use.",
      },
      {
        id: "fire-watch",
        text: "Someone watches the area during breaks and after the last flame, for as long as the permit says.",
      },
    ],
  },
  {
    id: "lead",
    title: "Lead",
    who: "Us, our families and anyone nearby",
    usual: ["lead"],
    controls: [
      {
        id: "lead-gloves",
        text: "Gloves on when handling lead, and overalls that stay at work.",
      },
      {
        id: "lead-wash",
        text: "Hands and face washed before eating, drinking or smoking, and before going home.",
      },
      {
        id: "lead-fumes",
        text: "Lead cut or welded outdoors or with good airflow, with the right mask on.",
      },
      {
        id: "lead-store",
        text: "Lead and offcuts kept away from children, and locked away overnight.",
      },
    ],
  },
  {
    id: "dust",
    title: "Dust from cutting",
    who: "Us and anyone nearby",
    usual: ["pitched", "lead"],
    controls: [
      {
        id: "dust-water",
        text: "Tiles, slates, brick and mortar cut with water or dust extraction on the tool.",
      },
      {
        id: "dust-mask",
        text: "FFP3 masks that have been fitted to the person wearing them.",
      },
      {
        id: "dust-place",
        text: "Cutting done away from other people, open windows and air vents.",
      },
    ],
  },
  {
    id: "lifting",
    title: "Heavy lifting",
    who: "Us",
    usual: ["pitched", "flat", "lead"],
    controls: [
      {
        id: "lifting-hoist",
        text: "A hoist, conveyor or crane gets materials up to the roof.",
      },
      {
        id: "lifting-two",
        text: "Two people for anything too heavy or awkward for one.",
      },
      {
        id: "lifting-spread",
        text: "Materials spread out so the roof and scaffold aren’t overloaded.",
      },
    ],
  },
  {
    id: "electric",
    title: "Electricity",
    who: "Us",
    usual: EVERY,
    controls: [
      {
        id: "electric-lines",
        text: "We’ve looked for overhead cables, and keep ladders, scaffold and metal lengths well clear.",
      },
      {
        id: "electric-company",
        text: "The electricity network company is called before we work near a live cable.",
      },
      {
        id: "electric-tools",
        text: "Cordless or 110 volt tools, checked before use.",
      },
      {
        id: "electric-solar",
        text: "Solar panels are switched off and disconnected by someone qualified before we work around them.",
      },
    ],
  },
  {
    id: "chemicals",
    title: "Adhesives, solvents and bitumen",
    who: "Us and anyone in the building",
    usual: ["flat"],
    controls: [
      {
        id: "chemicals-sheet",
        text: "We’ve read the safety data sheet for each product and brought the gloves, goggles and masks it asks for.",
      },
      {
        id: "chemicals-air",
        text: "Used with plenty of fresh air, and away from open windows and air vents.",
      },
      {
        id: "chemicals-burns",
        text: "For hot bitumen: gloves, long sleeves and face protection, with clean cold water close by for burns.",
      },
    ],
  },
  {
    id: "public",
    title: "Children and others getting onto the site",
    who: "The customer, children and neighbours",
    usual: ["pitched", "flat", "lead"],
    controls: [
      {
        id: "public-ladders",
        text: "Ladders taken away or boarded over whenever nobody is working.",
      },
      {
        id: "public-fence",
        text: "Site fenced or locked at the end of each day, with tools and materials put away.",
      },
      {
        id: "public-tell",
        text: "The customer and neighbours know when we’re working and where to keep clear.",
      },
    ],
  },
  {
    id: "alone",
    title: "Working alone",
    who: "Whoever is on their own",
    usual: [],
    controls: [
      {
        id: "alone-roof",
        text: "Nobody goes on the roof while they’re the only one on site.",
      },
      {
        id: "alone-call",
        text: "Someone knows where they are, and rings or comes round if they don’t check in.",
      },
    ],
  },
];

/** How the site is run. Shown together, with no "not on this job". */
export const RUNNING: Statement[] = [
  {
    id: "run-brief",
    text: "Everyone goes through this plan before they start, and we talk about the day’s work each morning.",
  },
  {
    id: "run-changes",
    text: "If the job or the weather changes, we stop, change the plan and tell everyone.",
  },
  {
    id: "run-stop",
    text: "Anyone can stop the work if they think it isn’t safe.",
  },
  {
    id: "run-trained",
    text: "Everyone is trained for what they’re doing, or watched by someone who is.",
  },
  {
    id: "run-firstaid",
    text: "There’s a first-aid kit and a charged phone on site.",
  },
  {
    id: "run-record",
    text: "Accidents and near misses are written down, and the serious ones reported to the Health and Safety Executive.",
  },
];

export interface Step extends Statement {
  usual: "all" | WorkType[];
}

/** In the order the work happens. */
export const STEPS: Step[] = [
  {
    id: "step-brief",
    text: "Meet the customer, agree where we park, store and work, and go through this plan with everyone.",
    usual: "all",
  },
  {
    id: "step-wildlife",
    text: "Look for nesting birds and signs of bats. If we find any, stop and get advice.",
    usual: "all",
  },
  {
    id: "step-access",
    text: "Put up the ladders, tower or scaffold, check them, and fence off the area below.",
    usual: "all",
  },
  {
    id: "step-inspect",
    text: "Check the roof from a safe place before anyone steps on it.",
    usual: "all",
  },
  {
    id: "step-load",
    text: "Get the materials up and spread them out.",
    usual: ["pitched", "flat", "lead"],
  },
  {
    id: "step-repair",
    text: "Take out the damaged part, fix what’s underneath, and fit matching materials.",
    usual: ["repair"],
  },
  {
    id: "step-strip",
    text: "Strip the old covering a section at a time, no more than we can cover the same day.",
    usual: ["pitched", "flat"],
  },
  {
    id: "step-timber",
    text: "Check the timbers or deck, and agree any repairs with the customer before we do them.",
    usual: ["pitched", "flat"],
  },
  {
    id: "step-pitched",
    text: "Fit the underlay and battens, then the tiles or slates, ridge and flashings.",
    usual: ["pitched"],
  },
  {
    id: "step-flat",
    text: "Lay the vapour layer, insulation and waterproofing to the maker’s instructions, then the edges and outlets.",
    usual: ["flat"],
  },
  {
    id: "step-gutters",
    text: "Take down the old gutters or boards, check the timber behind, fit the new ones and run water through them.",
    usual: ["gutters"],
  },
  {
    id: "step-chimney",
    text: "Rake out and repoint the chimney, and replace damaged pots or bricks.",
    usual: ["lead"],
  },
  {
    id: "step-lead",
    text: "Take off the old lead, then fit the new lead in the right lengths and seal the joints.",
    usual: ["lead"],
  },
  {
    id: "step-weathertight",
    text: "Leave the roof watertight every night.",
    usual: ["pitched", "flat", "lead"],
  },
  {
    id: "step-waste",
    text: "Take the waste away with a registered carrier and keep the paperwork.",
    usual: "all",
  },
  {
    id: "step-finish",
    text: "Check the work, clear up, take down the access and go through it with the customer.",
    usual: "all",
  },
];

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-GB")} characters.`);
const ids = (known: string[]) =>
  z
    .array(z.string().max(40))
    .max(200)
    .transform((all) => known.filter((id) => all.includes(id)));

const CONTROL_IDS = [...DANGERS.flatMap((d) => d.controls), ...RUNNING].map(
  (s) => s.id,
);

export const SafetyPlanSchema = z.object({
  work: ids(WORK_IDS) as unknown as z.ZodType<WorkType[]>,
  in_charge: text(200),
  phone: text(100),
  start_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Check the start date."),
  finish_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Check the finish date."),
  people: text(1000),
  told: text(2000),
  toilets: text(500),
  first_aider: text(200),
  hospital: text(300),
  controls: ids(CONTROL_IDS),
  not_here: ids(DANGERS.filter((d) => d.usual !== "all").map((d) => d.id)),
  other_dangers: text(3000),
  steps: ids(STEPS.map((s) => s.id)),
  other_steps: text(3000),
});

export type SafetyPlan = z.infer<typeof SafetyPlanSchema>;

export const EMPTY_PLAN: SafetyPlan = {
  work: [],
  in_charge: "",
  phone: "",
  start_date: "",
  finish_date: "",
  people: "",
  told: "",
  toilets: "",
  first_aider: "",
  hospital: "",
  controls: [],
  not_here: [],
  other_dangers: "",
  steps: [],
  other_steps: "",
};

/** The ticks from another job. What belongs to that job alone stays behind. */
export function copyTicks(plan: SafetyPlan, from: SafetyPlan): SafetyPlan {
  return {
    ...plan,
    work: from.work,
    controls: from.controls,
    steps: from.steps,
    in_charge: plan.in_charge || from.in_charge,
    phone: plan.phone || from.phone,
    first_aider: plan.first_aider || from.first_aider,
  };
}

const comesWith = (usual: "all" | WorkType[], work: WorkType[]) =>
  usual === "all" || usual.some((w) => work.includes(w));

export const isTicked = (danger: Danger, plan: SafetyPlan) =>
  danger.controls.some((c) => plan.controls.includes(c.id));

/** Dangers to deal with on this job: the usual ones, and any with a tick. */
export function dangersFor(plan: SafetyPlan): Danger[] {
  return DANGERS.filter(
    (d) => comesWith(d.usual, plan.work) || isTicked(d, plan),
  );
}

export function stepsFor(plan: SafetyPlan): Step[] {
  return STEPS.filter(
    (s) => comesWith(s.usual, plan.work) || plan.steps.includes(s.id),
  );
}

/** Marked as not on this job, and nothing ticked to say otherwise. */
export const isAbsent = (danger: Danger, plan: SafetyPlan) =>
  plan.not_here.includes(danger.id) && !isTicked(danger, plan);

/** What to finish before anyone can work to it. */
export function planGaps(plan: SafetyPlan): string[] {
  const open = dangersFor(plan).filter(
    (d) => !isTicked(d, plan) && !isAbsent(d, plan),
  );
  return [
    !plan.work.length && "Pick the kind of work.",
    !plan.in_charge.trim() && "Say who is in charge on site.",
    !plan.start_date && "Add the start date.",
    plan.start_date &&
      plan.finish_date &&
      plan.finish_date < plan.start_date &&
      "The finish date is before the start date.",
    !plan.toilets.trim() && "Say where people can use a toilet and wash.",
    !plan.hospital.trim() && "Add the nearest A&E.",
    ...(plan.work.length
      ? open.map((d) => `${d.title}: tick what you'll do about it.`)
      : []),
    !plan.steps.length &&
      !plan.other_steps.trim() &&
      "Tick the steps of the job.",
  ].filter((gap): gap is string => Boolean(gap));
}

/** Under a main contractor, theirs is the plan for the whole site. */
export function planTitle(kind: OwnJobKind | null): string {
  return kind === "contractor"
    ? "Risk assessment and method statement"
    : "Construction phase plan";
}
