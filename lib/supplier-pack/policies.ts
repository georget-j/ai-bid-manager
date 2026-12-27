// The written policies that supplier lists ask for, as statements a firm ticks.
//
// Only what the firm ticks goes in its policy. A policy is a promise the firm
// signs and can be audited on, so nothing here is written by AI and nothing is
// ticked for it. Where the statements come from: docs/SUPPLIER_PACK.md.

import { nameSafetyBody, type SafetyBody } from "@/lib/safety-body";

export interface Practice {
  /** Saved in supplier_packs.practices. Never reuse or rename one. */
  id: string;
  /** Show it through nameSafetyBody, which fits it to Northern Ireland. */
  text: string;
  /** Buyers or the law expect this, so the page points out when it's missing. */
  expected?: boolean;
}

export interface PolicyTemplate {
  id: string;
  title: string;
  /** Matches the names on the business profile, where there is one. */
  profileName?: string;
  /** Why buyers want it, shown on the page only. */
  why: string;
  /** Opens the policy. `firm` is the firm's name. */
  intent: (firm: string) => string;
  groups: { heading: string; practices: Practice[] }[];
}

export const POLICIES: PolicyTemplate[] = [
  {
    id: "health-safety",
    title: "Health and safety policy",
    profileName: "Health and safety",
    why: "Every list asks for this one. If you have five or more employees, the law says it must be written down.",
    intent: (firm) =>
      `At ${firm} we work on roofs, where one mistake can kill. We want everyone to go home safe: our own people, the people who use the building, and anyone passing by. This policy says how we do that.`,
    groups: [
      {
        heading: "Before we start",
        practices: [
          {
            id: "hs-ra",
            text: "We write a risk assessment and method statement for every job, and everyone working on it reads them first.",
            expected: true,
          },
          {
            id: "hs-cpp",
            text: "When we are the only contractor or the main one, we write a construction phase plan before work starts.",
            expected: true,
          },
          {
            id: "hs-asbestos",
            text: "On older roofs we ask for the asbestos information before we disturb anything. If we suspect asbestos, we stop until it has been checked.",
            expected: true,
          },
        ],
      },
      {
        heading: "Working at height",
        practices: [
          {
            id: "hs-edge",
            text: "Edge protection, or another safe system chosen in the risk assessment, is in place before anyone works on a roof.",
            expected: true,
          },
          {
            id: "hs-fragile",
            text: "We treat every roof as fragile until a competent person has confirmed it isn’t. Rooflights are covered or guarded.",
            expected: true,
          },
          {
            id: "hs-scaffold",
            text: "Scaffolding is put up by trained scaffolders. It is inspected before first use, at least every seven days, and after bad weather.",
            expected: true,
          },
          {
            id: "hs-ladders",
            text: "We only work from ladders for short, light jobs, and we secure them.",
          },
          {
            id: "hs-weather",
            text: "We come off the roof in high wind, ice, lightning or heavy rain, whatever the programme says.",
          },
        ],
      },
      {
        heading: "Fire, materials and equipment",
        practices: [
          {
            id: "hs-hotwork",
            text: "When we use a naked flame we follow a hot work permit, keep an extinguisher beside the work, and keep a fire watch after we finish.",
          },
          {
            id: "hs-coshh",
            text: "We assess the adhesives, solvents, dust and lead we work with, and give our people the right protective equipment free of charge.",
            expected: true,
          },
          {
            id: "hs-kit",
            text: "We check harnesses, ladders and power tools regularly, and take damaged kit out of use.",
          },
        ],
      },
      {
        heading: "Our people",
        practices: [
          {
            id: "hs-training",
            text: "Everyone is trained for the work they do, and we keep a record of their training and cards.",
            expected: true,
          },
          {
            id: "hs-subs",
            text: "We check a subcontractor’s insurance, training and safety record before they work for us.",
          },
          {
            id: "hs-consult",
            text: "We talk about safety with everyone on site, and anyone can stop a job they think is unsafe.",
            expected: true,
          },
          {
            id: "hs-welfare",
            text: "Every site has toilets, washing facilities, drinking water and somewhere to take a break.",
            expected: true,
          },
          {
            id: "hs-firstaid",
            text: "Every site has a first-aid kit and someone responsible for first aid.",
            expected: true,
          },
        ],
      },
      {
        heading: "If something goes wrong",
        practices: [
          {
            id: "hs-record",
            text: "We record every accident and near miss, and report the serious ones to the Health and Safety Executive as the law requires.",
            expected: true,
          },
          {
            id: "hs-learn",
            text: "We find out why it happened and change how we work.",
            expected: true,
          },
        ],
      },
    ],
  },
  {
    id: "environmental",
    title: "Environmental policy",
    profileName: "Environmental",
    why: "Roofing makes a lot of waste, so buyers want to know where theirs will go.",
    intent: (firm) =>
      `Taking off an old roof leaves a lot of waste. ${firm} takes responsibility for where it goes, and for the mess, noise and harm our work could cause along the way.`,
    groups: [
      {
        heading: "Waste",
        practices: [
          {
            id: "env-carrier",
            text: "Our waste is only moved by a registered waste carrier, and we keep the paperwork for at least two years.",
            expected: true,
          },
          {
            id: "env-hazard",
            text: "Asbestos and other hazardous waste is kept apart, removed by people allowed to handle it, and tracked on consignment notes.",
            expected: true,
          },
          {
            id: "env-separate",
            text: "We separate metal, timber, slate, tile and insulation so they can be reused or recycled.",
            expected: true,
          },
          {
            id: "env-order",
            text: "We measure carefully before we order, to cut down on offcuts and leftovers.",
          },
        ],
      },
      {
        heading: "On site",
        practices: [
          {
            id: "env-spill",
            text: "Fuel, solvents and adhesives are stored so they can’t leak into drains or soil.",
            expected: true,
          },
          {
            id: "env-wildlife",
            text: "We look for nesting birds and signs of bats before we start, and stop to get advice if we find any.",
          },
          {
            id: "env-noise",
            text: "We keep noise and dust down, and tell the neighbours before noisy work.",
          },
          {
            id: "env-travel",
            text: "We plan deliveries and travel to keep miles down.",
          },
        ],
      },
    ],
  },
  {
    id: "quality",
    title: "Quality policy",
    profileName: "Quality",
    why: "Shows how you stop bad work, and what you do when something isn’t right.",
    intent: (firm) =>
      `A roof is only finished when it keeps the weather out and the client is happy with it. This is how ${firm} makes sure of both.`,
    groups: [
      {
        heading: "Doing the job",
        practices: [
          {
            id: "q-agree",
            text: "We agree the work in writing before we start, and agree any change in writing before we do it.",
            expected: true,
          },
          {
            id: "q-materials",
            text: "We fit materials to the manufacturer’s instructions and the British Standards that apply.",
            expected: true,
          },
          {
            id: "q-check",
            text: "A competent person checks each stage before it is covered up.",
            expected: true,
          },
          {
            id: "q-photos",
            text: "We photograph the parts of the roof that can’t be seen once it is finished.",
          },
          {
            id: "q-subs",
            text: "Subcontractors work to the same standard, and we check their work ourselves.",
          },
        ],
      },
      {
        heading: "Handing over and putting right",
        practices: [
          {
            id: "q-handover",
            text: "We go through the finished work with the client and fix any snags.",
            expected: true,
          },
          {
            id: "q-certs",
            text: "We hand over the guarantees, certificates and maintenance advice that come with the roof.",
          },
          {
            id: "q-complaints",
            text: "We record every complaint, reply promptly, and put faulty work right at our own cost.",
            expected: true,
          },
          {
            id: "q-review",
            text: "At least once a year we look back over defects and complaints and change what we need to.",
            expected: true,
          },
        ],
      },
    ],
  },
  {
    id: "equality",
    title: "Equality, diversity and inclusion policy",
    profileName: "Equality, diversity and inclusion",
    why: "Public bodies have a legal duty on equality, so they ask the firms they use about it.",
    intent: (firm) =>
      `${firm} treats people fairly. We don’t discriminate because of age, disability, gender reassignment, marriage or civil partnership, pregnancy or maternity, race, religion or belief, sex or sexual orientation.`,
    groups: [
      {
        heading: "At work",
        practices: [
          {
            id: "eq-recruit",
            text: "We hire, train and promote people on their ability to do the job.",
            expected: true,
          },
          {
            id: "eq-bullying",
            text: "We don’t put up with bullying, harassment or discrimination, on site or off it, and we act when it happens.",
            expected: true,
          },
          {
            id: "eq-raise",
            text: "Anyone can raise a problem, and nobody is treated worse for doing so.",
            expected: true,
          },
          {
            id: "eq-adjust",
            text: "We make reasonable adjustments for disabled people who work for us or apply to.",
            expected: true,
          },
          {
            id: "eq-pay",
            text: "Everyone is paid at least the legal minimum wage, on time.",
            expected: true,
          },
        ],
      },
      {
        heading: "With the public",
        practices: [
          {
            id: "eq-residents",
            text: "We are polite and respectful to residents and building users, and ask what they need before we start.",
          },
          {
            id: "eq-subs",
            text: "We expect the same from our subcontractors.",
          },
        ],
      },
    ],
  },
  {
    id: "anti-bribery",
    title: "Anti-bribery policy",
    why: "The standard assessment for building firms asks to see one, whatever your size.",
    intent: (firm) =>
      `${firm} wins work on price and quality, and nothing else. We follow the Bribery Act 2010.`,
    groups: [
      {
        heading: "What we do",
        practices: [
          {
            id: "ab-none",
            text: "We never offer, pay, ask for or accept a bribe, directly or through anyone else.",
            expected: true,
          },
          {
            id: "ab-gifts",
            text: "We turn down any gift or hospitality that could look as if it buys a decision, and keep a record of what we give and receive.",
            expected: true,
          },
          {
            id: "ab-prices",
            text: "We set our own prices and never agree them, or who will bid, with a competitor.",
            expected: true,
          },
          {
            id: "ab-conflict",
            text: "If one of us has a personal link to a client or a decision, we tell the client.",
            expected: true,
          },
          {
            id: "ab-tax",
            text: "We pay the tax we owe and never help anyone else avoid paying theirs illegally.",
            expected: true,
          },
          {
            id: "ab-tell",
            text: "Everyone who works for us knows about this policy.",
            expected: true,
          },
        ],
      },
    ],
  },
  {
    id: "whistleblowing",
    title: "Speaking up policy",
    why: "Buyers often call this a whistleblowing policy. It says how people can report something wrong.",
    intent: (firm) =>
      `If something is wrong at ${firm}, we want to hear about it. This is our whistleblowing policy.`,
    groups: [
      {
        heading: "What we do",
        practices: [
          {
            id: "wb-raise",
            text: "Anyone who works for us can raise a concern in confidence.",
            expected: true,
          },
          {
            id: "wb-safe",
            text: "Nobody loses work or is treated badly for raising an honest concern.",
            expected: true,
          },
          {
            id: "wb-act",
            text: "We look into every concern and tell the person what we did about it.",
            expected: true,
          },
          {
            id: "wb-outside",
            text: "People can also go to an outside body, such as the Health and Safety Executive.",
            expected: true,
          },
        ],
      },
    ],
  },
  {
    id: "modern-slavery",
    title: "Modern slavery and right to work statement",
    profileName: "Modern slavery",
    why: "The law only requires a statement from large firms, but many buyers ask everyone for one.",
    intent: (firm) =>
      `Nobody should be forced to work, or be cheated out of their pay. ${firm} checks that this doesn’t happen on our jobs or in the firms we use.`,
    groups: [
      {
        heading: "What we do",
        practices: [
          {
            id: "ms-rtw",
            text: "We check that everyone we employ has the right to work in the UK before they start, and keep a record.",
            expected: true,
          },
          {
            id: "ms-agency",
            text: "We only use labour agencies and subcontractors we have checked.",
            expected: true,
          },
          {
            id: "ms-documents",
            text: "We never keep anyone’s passport or identity documents, or charge them to get a job.",
            expected: true,
          },
          {
            id: "ms-signs",
            text: "We know the signs of modern slavery, and report anything that worries us to the police or the Modern Slavery Helpline.",
            expected: true,
          },
        ],
      },
    ],
  },
];

export const practicesOf = (policy: PolicyTemplate): Practice[] =>
  policy.groups.flatMap((g) => g.practices);

export const PRACTICE_IDS = new Set(
  POLICIES.flatMap((p) => practicesOf(p).map((x) => x.id)),
);

/** The statements buyers expect that the firm hasn't ticked. */
export function missingPractices(
  policy: PolicyTemplate,
  ticked: string[],
): Practice[] {
  return practicesOf(policy).filter(
    (p) => p.expected && !ticked.includes(p.id),
  );
}

/** The policy as the firm would sign it, in the marks lib/answer-format reads. */
export function policyText(
  policy: PolicyTemplate,
  opts: { firm: string; ticked: string[]; safetyBody: SafetyBody },
): string {
  const groups = policy.groups
    .map((g) => ({
      heading: g.heading,
      practices: g.practices.filter((p) => opts.ticked.includes(p.id)),
    }))
    .filter((g) => g.practices.length > 0);
  return [
    policy.intent(opts.firm),
    ...groups.flatMap((g) => [
      `### ${g.heading}`,
      ...g.practices.map((p) => `- ${nameSafetyBody(p.text, opts.safetyBody)}`),
    ]),
  ].join("\n");
}
