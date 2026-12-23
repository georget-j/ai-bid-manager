// The Word files a firm sends when it applies to a supplier list: the whole pack,
// or one policy on its own, because many forms ask for each policy separately.
// Anything the firm hasn't filled in is left out, never shown as a gap.

import {
  BorderStyle,
  HeadingLevel,
  HeightRule,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  VerticalAlign,
  WidthType,
} from "docx";
import type { DocTheme } from "@/lib/brand";
import {
  answerBlocks,
  buildDocx,
  contents,
  cover,
  MUTED,
  para,
  run,
  sectionHeading,
  shares,
  textTable,
  WIDTH,
  type Child,
} from "@/lib/docx-kit";
import { coverFacts, insuranceRows } from "@/lib/profile-facts";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import {
  POLICIES,
  policyText,
  practicesOf,
  type PolicyTemplate,
} from "./policies";
import type { PastJob, SupplierPack } from "./types";

export interface PackInput {
  profile: OrganisationProfileRow;
  pack: SupplierPack;
  theme: DocTheme;
  now?: Date;
}

/** The policies we can write: something is ticked, and someone will sign it. */
export function writtenPolicies(pack: SupplierPack): PolicyTemplate[] {
  if (!pack.responsible_person || !pack.responsible_role) return [];
  return POLICIES.filter(
    (p) =>
      !pack.own_policies.includes(p.id) &&
      practicesOf(p).some((x) => pack.practices.includes(x.id)),
  );
}

/** Left blank for a pen or a typed name: we never sign for the firm. */
function signOff(pack: SupplierPack): Child[] {
  const rows = [
    ["Signed", ""],
    ["Name", `${pack.responsible_person}, ${pack.responsible_role}`],
    ["Date", ""],
    ["Next review", ""],
  ];
  const widths = shares([1, 4]);
  const none = { style: BorderStyle.NONE, size: 0, color: "auto" };
  const line = { style: BorderStyle.SINGLE, size: 4, color: "98A1AF" };
  // Kept together, so a signature never sits alone on a page.
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      children: [run("Who is responsible")],
    }),
    new Paragraph({
      keepNext: true,
      spacing: { after: 280 },
      children: [
        run(`${pack.responsible_person}, ${pack.responsible_role},`, {
          bold: true,
        }),
        run(" is responsible for this policy and reviews it every year."),
      ],
    }),
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: { top: none, left: none, right: none, bottom: none },
      rows: rows.map(
        ([label, value]) =>
          new TableRow({
            cantSplit: true,
            height: { value: 520, rule: HeightRule.ATLEAST },
            children: [label, value].map(
              (text, c) =>
                new TableCell({
                  width: { size: widths[c], type: WidthType.DXA },
                  verticalAlign: VerticalAlign.BOTTOM,
                  margins: { top: 80, bottom: 60, left: 0, right: 120 },
                  borders: {
                    top: none,
                    left: none,
                    right: none,
                    bottom: c === 1 ? line : none,
                  },
                  children: [
                    para(
                      text,
                      c === 0 ? { color: MUTED, size: 19 } : { bold: true },
                      {
                        spacing: { after: 0 },
                        keepNext: label !== "Next review",
                      },
                    ),
                  ],
                }),
            ),
          }),
      ),
    }),
  ];
}

function policyBody(
  policy: PolicyTemplate,
  { profile, pack, theme }: PackInput,
): Child[] {
  return [
    ...answerBlocks(
      theme,
      policyText(policy, {
        firm: profile.name,
        ticked: pack.practices,
      }),
    ),
    ...signOff(pack),
  ];
}

const list = (values: string[] | null | undefined) =>
  (values ?? [])
    .map((v) => v.trim())
    .filter(Boolean)
    .join(", ");

function detailRows(profile: OrganisationProfileRow): string[][] {
  const a = profile.registered_address;
  return [
    ["Business name", profile.name],
    ["Also trades as", list(profile.trading_names)],
    ["Company number", profile.company_number],
    ["VAT number", profile.vat_number],
    [
      "Address",
      list([a?.line1, a?.line2, a?.city, a?.postcode].map((v) => v ?? "")),
    ],
    ["Website", profile.website],
    [
      "Trading since",
      profile.year_established ?? profile.incorporation_date?.slice(0, 4),
    ],
    ["People", profile.employee_count],
    [
      "Yearly turnover",
      profile.annual_turnover != null
        ? `£${profile.annual_turnover.toLocaleString("en-GB")}`
        : null,
    ],
    ["Work we do", list(profile.services)],
    ["Areas we cover", list(profile.regions)],
    [
      "Accreditations and memberships",
      list([
        ...new Set([
          ...(profile.accreditations ?? []),
          ...(profile.certifications ?? []),
          ...(profile.memberships ?? []),
        ]),
      ]),
    ],
  ]
    .filter(([, value]) => value != null && value !== "")
    .map(([label, value]) => [String(label), String(value)]);
}

function jobBlocks(job: PastJob): Child[] {
  const facts = [
    job.client,
    job.value,
    job.finished && `Finished ${job.finished}`,
  ].filter(Boolean);
  const contact = [job.contact_name, job.contact_details].filter(Boolean);
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      children: [run(job.work)],
    }),
    para(facts.join("  |  "), {}, { keepNext: contact.length > 0 }),
    ...(contact.length > 0
      ? [
          new Paragraph({
            children: [
              run("Who to ask about it:  ", { color: MUTED }),
              run(contact.join(", ")),
            ],
          }),
        ]
      : []),
  ];
}

function safetyRecord(pack: SupplierPack): string[][] {
  return [
    ...(pack.reportable_accidents != null
      ? [
          [
            "Accidents reported to the Health and Safety Executive, last three years",
            pack.reportable_accidents === 0
              ? "None"
              : String(pack.reportable_accidents),
          ],
        ]
      : []),
    ...(pack.enforcement_action != null
      ? [
          [
            "Health and safety notices or prosecutions, last five years",
            pack.enforcement_action ? "Yes. Details on request" : "None",
          ],
        ]
      : []),
  ];
}

export async function generatePackDocx(input: PackInput): Promise<ArrayBuffer> {
  const { profile, pack, theme, now } = input;
  const insurance = insuranceRows(profile, now);
  const record = safetyRecord(pack);
  const own = POLICIES.filter((p) => pack.own_policies.includes(p.id));

  const sections: { label: string; body: Child[]; newPage?: boolean }[] = [
    {
      label: "Our business",
      body: textTable(theme, ["What", "Details"], detailRows(profile), [2, 5]),
    },
    ...(insurance.length > 0
      ? [
          {
            label: "Insurance",
            body: textTable(
              theme,
              ["Cover", "Amount", "Insurer and policy", "Valid until"],
              insurance,
              [4, 3, 4, 3],
            ),
          },
        ]
      : []),
    ...(pack.past_jobs.length > 0
      ? [
          {
            label: "Work we’ve done",
            body: pack.past_jobs.flatMap(jobBlocks),
          },
        ]
      : []),
    ...(record.length > 0
      ? [
          {
            label: "Safety record",
            body: textTable(theme, ["What", "Answer"], record, [5, 2]),
          },
        ]
      : []),
    ...writtenPolicies(pack).map((policy) => ({
      label: policy.title,
      newPage: true,
      body: policyBody(policy, input),
    })),
    ...(own.length > 0
      ? [
          {
            label: "Policies sent separately",
            body: answerBlocks(
              theme,
              own.map((p) => `- ${p.title}`).join("\n"),
            ),
          },
        ]
      : []),
  ];

  return buildDocx(theme, {
    firm: profile.name,
    title: `${profile.name}: supplier pack`,
    description: `Company information and policies from ${profile.name}`,
    children: [
      ...cover(theme, {
        firm: profile.name,
        kicker: "Company information and policies",
        title: profile.name,
        subtitle: list(profile.services.slice(0, 3)) || null,
        facts: coverFacts(profile, now),
      }),
      ...contents(
        theme,
        sections.map((s) => s.label),
      ),
      ...sections.flatMap((s, i) => [
        sectionHeading(theme, s.label, i, s.newPage ?? false),
        ...s.body,
      ]),
    ],
  });
}

export async function generatePolicyDocx(
  policy: PolicyTemplate,
  input: PackInput,
): Promise<ArrayBuffer> {
  const firm = input.profile.name;
  return buildDocx(input.theme, {
    firm,
    title: `${firm}: ${policy.title}`,
    description: `${policy.title} from ${firm}`,
    // There is no cover, so the logo belongs on the first page too.
    firstPageSame: true,
    children: [
      para(firm, { bold: true, color: input.theme.accent, size: 22 }),
      para(policy.title, {}, { style: "Title" }),
      ...policyBody(policy, input),
    ],
  });
}
