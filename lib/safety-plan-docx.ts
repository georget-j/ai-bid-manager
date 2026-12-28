// The Word file of a job's safety plan. Only what the firm ticked or typed is in it.

import { HeadingLevel, Paragraph } from "docx";
import type { DocTheme } from "@/lib/brand";
import {
  buildDocx,
  para,
  run,
  signLines,
  textTable,
  type Child,
} from "@/lib/docx-kit";
import type { OwnJobKind } from "@/lib/own-jobs";
import { nameSafetyBody, type SafetyBody } from "@/lib/safety-body";
import {
  dangersFor,
  isAbsent,
  planTitle,
  RUNNING,
  STEPS,
  WORK_TYPES,
  type SafetyPlan,
} from "@/lib/safety-plan";

const heading = (text: string, newPage = false) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    pageBreakBefore: newPage,
    children: [run(text)],
  });

const textLines = (text: string) =>
  text
    .split(/\n+/)
    // Takes off "1." or "2)", but not the start of a size such as "2.4m".
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)](?!\d))\s*/, "").trim())
    .filter(Boolean);

const listed = (reference: "bullets" | "steps", lines: string[]): Child[] =>
  lines.map(
    (line) =>
      new Paragraph({
        numbering: { reference, level: 0 },
        spacing: { after: 80 },
        children: [run(line)],
      }),
  );

/** A calendar day, whatever the server's time zone. */
const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export async function generateSafetyPlanDocx({
  job,
  plan,
  firm,
  theme,
}: {
  job: {
    title: string;
    customer: string | null;
    place: string | null;
    contact: string | null;
    kind: OwnJobKind | null;
    safetyBody: SafetyBody;
  };
  plan: SafetyPlan;
  firm: string;
  theme: DocTheme;
}): Promise<ArrayBuffer> {
  const title = planTitle(job.kind);
  const dangers = dangersFor(plan).filter((d) => !isAbsent(d, plan));
  const facts: [string, string | null][] = [
    ["Job", job.title],
    [
      "Kind of work",
      WORK_TYPES.filter((w) => plan.work.includes(w.id))
        .map((w) => w.label)
        .join(", "),
    ],
    [job.kind === "contractor" ? "Main contractor" : "Customer", job.customer],
    ["Customer’s contact", job.contact],
    ["Where", job.place],
    ["Starts", day(plan.start_date)],
    ["Should finish", plan.finish_date && day(plan.finish_date)],
    [
      "In charge on site",
      [plan.in_charge, plan.phone].filter(Boolean).join(", "),
    ],
    ["Who else is on site", textLines(plan.people).join("; ")],
    ["Toilet, washing and breaks", textLines(plan.toilets).join("; ")],
    ["First aid", plan.first_aider],
    ["Nearest A&E", plan.hospital],
  ];
  const steps = [
    ...STEPS.filter((s) => plan.steps.includes(s.id)).map((s) => s.text),
    ...textLines(plan.other_steps),
  ];

  return buildDocx(theme, {
    firm,
    title: `${title}: ${job.title}`,
    description: `${title} from ${firm}`,
    firstPageSame: true,
    children: [
      para(firm, { bold: true, color: theme.accent, size: 22 }),
      para(title, { size: 44 }, { style: "Title", spacing: { after: 100 } }),
      ...(job.kind === "contractor"
        ? []
        : [
            new Paragraph({
              children: [
                run(
                  "With our risk assessment and method statement for this job.",
                ),
              ],
            }),
          ]),
      heading("The job"),
      ...textTable(
        theme,
        ["What", "Details"],
        facts.flatMap(([label, value]) => (value ? [[label, value]] : [])),
        [2, 5],
      ),
      ...(plan.told.trim()
        ? [
            heading("What we’ve been told about the building"),
            ...listed("bullets", textLines(plan.told)),
          ]
        : []),
      heading("The dangers and what we’ll do", true),
      ...dangers.flatMap((danger) => [
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [run(danger.title)],
        }),
        new Paragraph({
          keepNext: true,
          spacing: { after: 60 },
          children: [run(`Who could be hurt: ${danger.who.toLowerCase()}.`)],
        }),
        ...listed(
          "bullets",
          danger.controls
            .filter((c) => plan.controls.includes(c.id))
            .map((c) => c.text),
        ),
      ]),
      ...(plan.other_dangers.trim()
        ? [
            new Paragraph({
              heading: HeadingLevel.HEADING_3,
              children: [run("Other dangers on this job")],
            }),
            ...listed("bullets", textLines(plan.other_dangers)),
          ]
        : []),
      heading("How we’ll do the work, in order"),
      ...listed("steps", steps),
      ...(RUNNING.some((r) => plan.controls.includes(r.id))
        ? [
            heading("Keeping it safe each day"),
            ...listed(
              "bullets",
              RUNNING.filter((r) => plan.controls.includes(r.id)).map((r) =>
                nameSafetyBody(r.text, job.safetyBody),
              ),
            ),
          ]
        : []),
      heading("Read and agreed"),
      new Paragraph({
        keepNext: true,
        children: [
          run(
            "The person in charge signs first. Then everyone working on the job signs to say they’ve read it.",
          ),
        ],
      }),
      signLines([
        ["In charge", plan.in_charge],
        ["Signed", ""],
        ["Date", ""],
        ["Name, signed", ""],
        ["Name, signed", ""],
        ["Name, signed", ""],
      ]),
    ],
  });
}
