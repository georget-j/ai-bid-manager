// A past job as the buyer sees it: the facts, the story, the client's words and the
// photos. The supplier pack and every tender response use the same one.

import {
  HeadingLevel,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  WidthType,
} from "docx";
import { fitLogo, type DocTheme } from "@/lib/brand";
import {
  answerBlocks,
  MUTED,
  NO_BORDERS,
  para,
  run,
  shares,
  WIDTH,
  type Child,
} from "@/lib/docx-kit";
import type { JobPhoto, PastJob } from "./types";

/** The pictures by photo id. One that couldn't be loaded is left out. */
export type PhotoFiles = Map<string, Uint8Array>;

function facts(job: PastJob): [string, string][] {
  const rows: [string, string | undefined][] = [
    ["Client", job.client],
    ["Value", job.value],
    ["Finished", job.finished],
    ["Building", [job.building, job.listing].filter(Boolean).join(". ")],
    ["Roof and materials", job.roof],
    ["Architect or surveyor", job.architect],
    [
      "Who to ask about it",
      [job.contact_name, job.contact_details].filter(Boolean).join(", "),
    ],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}

function photoGrid(photos: JobPhoto[], files: PhotoFiles): Child[] {
  const found = photos.flatMap((photo) => {
    const data = files.get(photo.id);
    return data ? [{ photo, data }] : [];
  });
  if (found.length === 0) return [];
  const widths = shares([1, 1]);
  const cell = (item: (typeof found)[number] | undefined, c: number) =>
    new TableCell({
      width: { size: widths[c], type: WidthType.DXA },
      margins: {
        top: 80,
        bottom: 80,
        left: c === 0 ? 0 : 100,
        right: c === 0 ? 100 : 0,
      },
      children: item
        ? [
            new Paragraph({
              keepNext: true,
              spacing: { after: 40 },
              children: [
                new ImageRun({
                  type: "jpg",
                  data: item.data,
                  // Half the page in pixels, and no taller than a third of it.
                  transformation: fitLogo(item.photo, 312, 300),
                  altText: {
                    name: item.photo.stage,
                    title: item.photo.stage,
                    description: `Photo of the job: ${item.photo.stage.toLowerCase()}`,
                  },
                }),
              ],
            }),
            para(
              item.photo.stage,
              { size: 17, color: MUTED },
              { spacing: { after: 0 } },
            ),
          ]
        : [new Paragraph({ children: [] })],
    });
  const rows = Array.from({ length: Math.ceil(found.length / 2) }, (_, r) => r);
  return [
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            children: [0, 1].map((c) => cell(found[r * 2 + c], c)),
          }),
      ),
    }),
    new Paragraph({ spacing: { before: 0, after: 160 }, children: [] }),
  ];
}

/** Typed text goes in as typed, one paragraph for each line. */
const paragraphs = (text: string) =>
  text
    .split(/\n+/)
    .filter((line) => line.trim())
    .map((line) => new Paragraph({ children: [run(line.trim())] }));

export function projectSheet(
  theme: DocTheme,
  job: PastJob,
  files: PhotoFiles,
): Child[] {
  const quote = job.quote?.replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "");
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      children: [run(job.work)],
    }),
    ...facts(job).map(
      ([label, value]) =>
        new Paragraph({
          spacing: { after: 40 },
          keepNext: true,
          children: [run(`${label}:  `, { color: MUTED }), run(value)],
        }),
    ),
    new Paragraph({ spacing: { after: 60 }, children: [] }),
    ...(job.problem
      ? [
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            children: [run("A problem we solved")],
          }),
          ...paragraphs(job.problem),
        ]
      : []),
    ...(quote
      ? answerBlocks(
          theme,
          `> “${quote}”${job.quote_by ? ` - ${job.quote_by}` : ""}`,
        )
      : []),
    ...photoGrid(job.photos ?? [], files),
  ];
}
