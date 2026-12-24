// The National Lottery Heritage Fund's list of everything it has funded since 2013,
// published every quarter under the Open Government Licence.

import { parse } from "csv-parse/sync";
import { regionOfCouncil } from "./councils";
import { get } from "./fetch";
import { calm, mentionsRoof } from "./roof-words";
import type { Building, GrantList, RepairGrant } from "./types";

const PAGE = "https://www.heritagefund.org.uk/about/insight/open-data";
/** "nlhf_360data_01042013-30092026.csv", with the date it runs to. */
const FILE =
  /href="([^"]*nlhf_360data_\d{8}[-_](\d{2})(\d{2})(20\d{2})\.csv)"/gi;
const KEEP_DAYS = 2 * 365;
const DAY_MS = 86_400_000;

const CHURCH =
  /\b(church|chapel|cathedral|minster|abbey|priory|parish|parochial|pcc|synagogue|mosque|temple|gurdwara|meeting house|kirk|places? of worship)\b/i;
const REPAIR =
  /\b(repair\w*|re-?roof\w*|replac\w*|restor\w*|renew\w*|conserv\w*|leak\w*|re-?slat\w*|re-?til\w*|re-?lead\w*|weather-?tight|water-?tight|wind and water|at risk|urgent|new roof|roof(ing)? works?|problems?|fail(ed|ing|ure))\b/i;

const isRoofRepair = (sentence: string) =>
  REPAIR.test(sentence) && mentionsRoof(sentence);

/** The titles come wrapped in quote marks. */
function tidy(title: string): string {
  return title
    .replace(/\s+/g, " ")
    .replace(/^["“”]+|["“”]+$/g, "")
    .replace(/^[‘'](.*)[’']$/, "$1")
    .trim();
}

/**
 * "Cowley: St Mary" as "St Mary, Cowley", and "The Parochial Church Council of the
 * Ecclesiastical Parish of Paignton" as "Paignton Parochial Church Council".
 */
export function shortName(recipient: string): string {
  const name = recipient.replace(/\s+/g, " ").replace(/\.$/, "").trim();
  const council =
    /^(?:the )?parochial church council (?:of|for) the ecclesiastical parish of (?:the )?(.+)$/i.exec(
      name,
    );
  if (council) return `${council[1]} Parochial Church Council`;
  const [place, saint, ...more] = name.split(": ");
  if (!saint || more.length > 0) return name;
  return place === saint ? saint : `${saint}, ${place}`;
}

const MAX_ROOF_WORK = 220;

/** The first sentence about the roof, because titles rarely say what is wrong. */
export function roofWork(details: string): string | null {
  const sentences = details
    .replace(/["“”]/g, "")
    .split(/(?<=(?<!\bSt)[.!?])\s+(?=[A-Z‘'])|[\r\n•]+/)
    .map((s) =>
      s
        .replace(/\s+/g, " ")
        .replace(/^[\s\-–*]+/, "")
        .trim(),
    );
  const sentence = sentences.find(isRoofRepair);
  if (!sentence || sentence.length <= MAX_ROOF_WORK) return sentence ?? null;
  // Keep the part that names the roof.
  const at = sentence.search(/roof/i);
  const from =
    at < MAX_ROOF_WORK - 40 ? 0 : sentence.lastIndexOf(" ", at - 80) + 1;
  const cut = sentence.slice(from, from + MAX_ROOF_WORK);
  const whole =
    from + MAX_ROOF_WORK >= sentence.length
      ? cut
      : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
  return from > 0 ? `…${whole}` : whole;
}

export function buildingOf(text: string): Building {
  return CHURCH.test(text) ? "church" : "other";
}

const COLUMNS = {
  id: "Project Reference",
  title: "Title",
  details: "Description",
  amount: "Amount Awarded",
  date: "Award Date",
  recipient: "Recipient Org:Name",
  council: "Beneficiary Location:Name",
  code: "Beneficiary Location:Geographic Code",
};

export const heritageFund: GrantList = {
  name: "heritage-fund",
  displayName: "Heritage Fund grants",
  version: 1,

  async findFiles() {
    const html = await (await get(PAGE)).text();
    const files = [...html.matchAll(FILE)].map(([, href, d, m, y]) => ({
      url: new URL(href, PAGE).href,
      to: `${y}-${m}-${d}`,
    }));
    const newest = files.sort((a, b) => b.to.localeCompare(a.to))[0];
    if (!newest) throw new Error("No file found on the open data page");
    return [{ url: newest.url }];
  },

  read(file, _about, now): RepairGrant[] {
    const rows: Array<Record<string, string>> = parse(file, {
      columns: (names: string[]) => names.map((n) => n.trim()),
      bom: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    });
    const missing = Object.values(COLUMNS).filter(
      (c) => !(c in (rows[0] ?? {})),
    );
    if (missing.length > 0) {
      throw new Error(`Columns not found: ${missing.join(", ")}`);
    }
    const since = new Date(now.getTime() - KEEP_DAYS * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return rows.flatMap((row): RepairGrant[] => {
      const date = row[COLUMNS.date].slice(0, 10);
      const title = calm(tidy(row[COLUMNS.title]));
      const details = row[COLUMNS.details];
      const work = roofWork(details);
      // Some only name the roof in the title. A roof mentioned in passing, such as
      // one that visitors can go up to, isn't work on it.
      const inTitle =
        mentionsRoof(title) && REPAIR.test(`${title}. ${details}`);
      if (!(date >= since) || !(work || inTitle)) return [];
      return [
        {
          id: `heritage-fund:${row[COLUMNS.id]}`,
          list_name: "heritage-fund",
          building: buildingOf(
            `${title} ${row[COLUMNS.recipient]}. ${details}`,
          ),
          recipient: shortName(row[COLUMNS.recipient]),
          project: title,
          roof_work: work,
          council: row[COLUMNS.council] || null,
          region: regionOfCouncil(row[COLUMNS.council], row[COLUMNS.code]),
          amount: Number(row[COLUMNS.amount]) || null,
          awarded_on: date,
        },
      ];
    });
  },
};
