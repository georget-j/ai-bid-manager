// The Word file of a tender response. The look comes from lib/docx-kit.ts.

import { HeadingLevel, Paragraph } from "docx";
import { lengthNote, limitText } from "@/lib/answer-limits";
import { parseAnswer, parseInline, type Inline } from "@/lib/answer-format";
import { brandTheme, type DocTheme } from "@/lib/brand";
import {
  answerBlocks,
  buildDocx,
  contents,
  cover,
  dataTable,
  fill,
  MUTED,
  para,
  run,
  sectionHeading,
  shares,
  textTable,
  type Child,
  type CoverFact,
} from "@/lib/docx-kit";
import { PRESET_SOURCE } from "@/lib/response-preset";
import {
  projectSheet,
  type PhotoFiles,
} from "@/lib/supplier-pack/project-sheets";
import type { PastJob } from "@/lib/supplier-pack/types";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ResponseQuestion {
  id: string;
  question_text: string;
  section_ref: string | null;
  source_document?: string | null;
  question_class: "question" | "requirement" | "guidance";
  sort_order: number | null;
  word_limit: number | null;
  page_limit?: number | null;
  char_limit?: number | null;
  weighting?: string | null;
  /** What the firm still has to add. Working copy only. */
  to_add?: string[];
  ai_draft: string | null;
  answer_status: string;
}

export interface ResponseOpportunity {
  title: string;
  buyer_name: string | null;
  source_id?: string | null;
  /** A form the firm uploaded. Its answers have no "approved" step to count. */
  is_form?: boolean;
}

export interface ExportGapResult {
  question_text: string;
  section_ref: string | null;
  coverage: "covered" | "partial" | "missing" | "expired";
  risk_level: "low" | "medium" | "high";
  gap_note: string;
}

export interface ExportGapReport {
  client_name: string;
  coverage_score: number;
  covered: number;
  partial: number;
  missing: number;
  expired: number;
  results: ExportGapResult[];
}

// ── Answers ───────────────────────────────────────────────────────────────────

const STATUS_NOTE: Record<string, string> = {
  unanswered: "Not answered yet",
  drafted: "Draft: read it and approve it",
  "needs-review": "Draft: needs your input",
};

function workingNote(item: ResponseQuestion): Paragraph[] {
  const length = limitText(item) ? lengthNote(item.ai_draft ?? "", item) : null;
  const notes = [
    STATUS_NOTE[item.answer_status],
    item.weighting ? `Worth ${item.weighting}` : null,
    length?.text,
  ].filter(Boolean);
  return [
    ...(notes.length > 0
      ? [
          para(
            notes.join("  |  "),
            {
              bold: true,
              size: 17,
              color: length?.over ? "B42318" : "9A6200",
            },
            { spacing: { after: 100 }, keepNext: true },
          ),
        ]
      : []),
    ...(item.to_add ?? []).map((text) =>
      para(`You need to add: ${text}`, { size: 17, color: "9A6200" }),
    ),
  ];
}

function questionBlocks(
  theme: DocTheme,
  item: ResponseQuestion,
  number: string | null,
  forBuyer: boolean,
): Child[] {
  // A preset heading is ours, so repeating it as the buyer's question is noise.
  const asked = item.source_document !== PRESET_SOURCE;
  return [
    ...(asked
      ? [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [
              ...(number ? [run(`${number}  `, { color: theme.accent })] : []),
              run(item.question_text),
            ],
          }),
        ]
      : []),
    ...(forBuyer ? [] : workingNote(item)),
    ...(item.ai_draft?.trim()
      ? answerBlocks(theme, item.ai_draft)
      : [para("[Answer to be written]", { color: MUTED })]),
  ];
}

function requirementsTable(
  theme: DocTheme,
  items: ResponseQuestion[],
  forBuyer: boolean,
): Child[] {
  return dataTable(
    theme,
    ["You asked for", "Our answer"].map(parseInline),
    items.map((item) => [
      [{ text: item.question_text, style: "plain" }],
      [
        ...parseAnswer(item.ai_draft ?? "To be confirmed").flatMap(
          (block, i): Inline[] => {
            const parts =
              block.type === "list"
                ? block.items
                : block.type === "table"
                  ? block.rows.map((row) => row.flat())
                  : [block.content];
            return parts.flatMap((part, j): Inline[] => [
              ...(i + j > 0 ? [{ text: " ", style: "plain" } as const] : []),
              ...part,
            ]);
          },
        ),
        ...(!forBuyer && STATUS_NOTE[item.answer_status]
          ? [
              {
                text: ` (${STATUS_NOTE[item.answer_status]})`,
                style: "bold",
              } as const,
            ]
          : []),
      ],
    ]),
    shares([2, 3]),
  );
}

function sectionBlocks(
  theme: DocTheme,
  section: { label: string; items: ResponseQuestion[] },
  index: number,
  opts: { heading: boolean; newPage: boolean; forBuyer: boolean },
): Child[] {
  const out: Child[] = [];
  if (opts.heading) {
    out.push(sectionHeading(theme, section.label, index, opts.newPage));
  }

  const questions = section.items.filter(
    (i) => i.question_class === "question",
  ).length;
  let q = 0;
  for (let i = 0; i < section.items.length; i++) {
    const item = section.items[i];
    if (item.question_class === "guidance") {
      out.push(
        new Paragraph({
          shading: fill("FFF7E0"),
          children: [
            run("From the buyer: ", { bold: true, size: 19, color: "7A4B00" }),
            run(item.question_text, { size: 19, color: "7A4B00" }),
          ],
        }),
      );
    } else if (item.question_class === "requirement") {
      const group = [item];
      while (section.items[i + 1]?.question_class === "requirement") {
        group.push(section.items[++i]);
      }
      out.push(...requirementsTable(theme, group, opts.forBuyer));
    } else {
      q++;
      const number = opts.heading
        ? questions > 1
          ? `${index + 1}.${q}`
          : null
        : String(q);
      out.push(...questionBlocks(theme, item, number, opts.forBuyer));
    }
  }
  return out;
}

// ── Appendices for the working copy ───────────────────────────────────────────

function appendixHeading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: true,
    children: [run(text)],
  });
}

function summaryAppendix(
  theme: DocTheme,
  sections: { label: string; items: ResponseQuestion[] }[],
): Child[] {
  const answered = (i: ResponseQuestion) =>
    Boolean(i.ai_draft) && i.answer_status !== "unanswered";
  const rows = sections.map(({ label, items }) => {
    const toAnswer = items.filter((i) => i.question_class !== "guidance");
    return {
      label,
      total: toAnswer.length,
      answered: toAnswer.filter(answered).length,
      approved: toAnswer.filter((i) => i.answer_status === "approved").length,
    };
  });
  const sum = (key: "total" | "answered" | "approved") =>
    rows.reduce((n, row) => n + row[key], 0);
  return [
    appendixHeading("Response Summary"),
    para(
      `${sum("answered")} of ${sum("total")} answers drafted, ${sum("approved")} approved.`,
      {},
    ),
    ...textTable(
      theme,
      ["Section", "To answer", "Drafted", "Approved"],
      rows.map((r) => [
        r.label,
        String(r.total),
        String(r.answered),
        String(r.approved),
      ]),
      [5, 2, 2, 2],
    ),
  ];
}

const COVERAGE_LABELS: Record<string, string> = {
  covered: "Covered",
  partial: "Expiring",
  missing: "Missing",
  expired: "Expired",
};

function gapReportSection(theme: DocTheme, report: ExportGapReport): Child[] {
  return [
    appendixHeading("Evidence gaps"),
    para(
      `${report.client_name}: ${report.coverage_score}% covered. ${report.covered} covered, ${report.partial} expiring, ${report.missing} missing, ${report.expired} expired.`,
      {},
    ),
    ...textTable(
      theme,
      ["Requirement", "Section", "Status", "What to do"],
      report.results.map((r) => [
        r.question_text,
        r.section_ref ?? "General",
        COVERAGE_LABELS[r.coverage] ?? r.coverage,
        r.gap_note,
      ]),
      [40, 18, 14, 28],
    ),
  ];
}

const PROJECTS_HEADING = "Our past projects";

// ── Main export function ───────────────────────────────────────────────────────

export async function generateResponseDocx(
  opportunity: ResponseOpportunity,
  orgName: string,
  questions: ResponseQuestion[],
  gapReport?: ExportGapReport | null,
  /** The version to send. Leaves out notes, counts, drafts' labels and reports. */
  forBuyer = false,
  coverFacts: CoverFact[] = [],
  /** The firm's own look. */
  theme: DocTheme = brandTheme(null),
  /** Past jobs the firm picked for this buyer. */
  projects: { jobs: PastJob[]; photos: PhotoFiles } | null = null,
): Promise<ArrayBuffer> {
  const sorted = [...questions].sort(
    (a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity) || 0,
  );

  const sectionMap = new Map<string, ResponseQuestion[]>();
  for (const q of sorted) {
    if (forBuyer && q.question_class === "guidance") continue;
    const key = q.section_ref ?? "General";
    sectionMap.set(key, [...(sectionMap.get(key) ?? []), q]);
  }
  const sections = [...sectionMap].map(([label, items]) => ({ label, items }));

  const showHeadings = sections.length > 1;
  const showContents = sections.length > 3;
  const showProjects = projects !== null && projects.jobs.length > 0;
  const body: Child[] = [
    ...cover(theme, {
      firm: orgName,
      kicker: forBuyer
        ? opportunity.is_form
          ? "Our answers"
          : "Our proposal"
        : "Working copy, not for the buyer",
      title: opportunity.title,
      subtitle: opportunity.buyer_name ? `For ${opportunity.buyer_name}` : null,
      facts: coverFacts,
      details: opportunity.source_id
        ? [["Reference", opportunity.source_id]]
        : [],
    }),
    ...(showContents
      ? contents(theme, [
          ...sections.map((s) => s.label),
          ...(showProjects ? [PROJECTS_HEADING] : []),
        ])
      : []),
    ...(showHeadings
      ? []
      : [new Paragraph({ pageBreakBefore: true, children: [] })]),
    ...sections.flatMap((section, i) =>
      sectionBlocks(theme, section, i, {
        heading: showHeadings,
        newPage: i === 0 && !showContents,
        forBuyer,
      }),
    ),
    ...(showProjects
      ? [
          showHeadings
            ? sectionHeading(theme, PROJECTS_HEADING, sections.length, true)
            : appendixHeading(PROJECTS_HEADING),
          ...projects.jobs.flatMap((job) =>
            projectSheet(theme, job, projects.photos),
          ),
        ]
      : []),
    ...(forBuyer || opportunity.is_form
      ? []
      : summaryAppendix(theme, sections)),
    ...(!forBuyer && gapReport && gapReport.results.length > 0
      ? gapReportSection(theme, gapReport)
      : []),
  ];

  return buildDocx(theme, {
    firm: orgName,
    title: `Response: ${opportunity.title}`,
    description: `Tender response prepared by ${orgName}`,
    children: body,
  });
}
