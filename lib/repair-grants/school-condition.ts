// Academies and colleges given money by the Condition Improvement Fund. The
// Department for Education publishes the winners each May and the successful
// appeals in the summer, under the Open Government Licence.

import * as XLSX from "xlsx";
import { regionOfCouncil } from "./councils";
import { getIfThere } from "./fetch";
import { calm, mentionsRoof } from "./roof-words";
import type { GrantFile, GrantList, RepairGrant } from "./types";

const API = "https://www.gov.uk/api/content/government/publications/";

interface Publication {
  first_published_at: string;
  details: {
    attachments?: Array<{ url: string; title: string }>;
    change_history?: Array<{ note: string; public_timestamp: string }>;
  };
}

/** The winners' file and the appeals file name their columns differently. */
const COLUMNS = {
  ref: /^project ref/i,
  recipient: /^school name$/i,
  council: /^(la|local authority)( name)?$/i,
  project: /^project name$/i,
};

export const schoolCondition: GrantList = {
  name: "school-condition",
  displayName: "School repair grants",
  version: 1,

  async findFiles(now) {
    // A round is named after the financial year it pays for: "2026-to-2027".
    for (const year of [now.getFullYear(), now.getFullYear() - 1]) {
      const res = await getIfThere(
        `${API}condition-improvement-fund-${year}-to-${year + 1}-outcome`,
      );
      if (!res) continue;
      const page = (await res.json()) as Publication;
      const appealsAdded = page.details.change_history?.find((c) =>
        /appeal/i.test(c.note),
      )?.public_timestamp;
      const files = (page.details.attachments ?? []).flatMap(
        ({ url, title }): GrantFile[] => {
          const appeals = /appeal/i.test(title);
          if (!appeals && !/(?<!regional) outcomes?$/i.test(title.trim())) {
            return [];
          }
          const announced =
            (appeals && appealsAdded) || page.first_published_at;
          return [{ url, announced: announced.slice(0, 10) }];
        },
      );
      if (files.length > 0) return files;
    }
    throw new Error("No outcome page found on GOV.UK");
  },

  read(file, { announced }): RepairGrant[] {
    const book = XLSX.read(file, { type: "buffer" });
    return book.SheetNames.flatMap((sheet) => {
      const [header = [], ...rows] = XLSX.utils
        .sheet_to_json<unknown[]>(book.Sheets[sheet], { header: 1, defval: "" })
        .map((row) => row.map((cell) => String(cell).trim()));
      const column = (name: keyof typeof COLUMNS) => {
        const at = header.findIndex((h) => COLUMNS[name].test(h));
        if (at < 0) throw new Error(`Column not found in “${sheet}”: ${name}`);
        return at;
      };
      const ref = column("ref");
      const recipient = column("recipient");
      const council = column("council");
      const project = column("project");
      return rows.flatMap((row): RepairGrant[] => {
        const work = row[project].replace(/\s+/g, " ");
        if (!row[ref] || !mentionsRoof(work)) return [];
        return [
          {
            id: `school-condition:${row[ref]}`,
            list_name: "school-condition",
            building: "school",
            recipient: row[recipient],
            project: calm(work),
            roof_work: null,
            council: row[council] || null,
            region: regionOfCouncil(row[council]),
            // The lists don't say how much each school was given.
            amount: null,
            awarded_on: announced!,
          },
        ];
      });
    });
  },
};
