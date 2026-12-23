import * as XLSX from "xlsx";
import type { ExtractionResult } from "../types/ingestion";

const SHEET = "Sheet: ";

/** Text saved before every sheet was read. It has no sheet names in it. */
export function isFirstSheetOnly(fileName: string, text: string): boolean {
  return /\.xlsx$/i.test(fileName) && !text.startsWith(SHEET);
}

function rowsOf(sheet: XLSX.WorkSheet): string[][] {
  return XLSX.utils
    .sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: false })
    .map((row) => row.map((cell) => String(cell ?? "").trim()))
    .filter((row) => row.some(Boolean));
}

/**
 * "Item: Scaffold  Qty: 1" where the first row names every column. Pricing files
 * often start with a title instead, and then the cells are just listed.
 */
function sheetText(rows: string[][]): string {
  const [header, ...body] = rows;
  const width = Math.max(...rows.map((row) => row.length));
  const named =
    body.length > 0 &&
    header.length === width &&
    header.length > 1 &&
    header.every(Boolean);
  if (!named) {
    return rows.map((row) => row.filter(Boolean).join(" | ")).join("\n");
  }
  return body
    .map((row) =>
      header.map((name, i) => `${name}: ${row[i] ?? ""}`).join("  "),
    )
    .join("\n");
}

export async function extract(
  buffer: Buffer,
  fileName: string,
): Promise<ExtractionResult> {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const text = workbook.SheetNames.flatMap((name) => {
    const rows = rowsOf(workbook.Sheets[name]);
    return rows.length > 0 ? [`${SHEET}${name}\n${sheetText(rows)}`] : [];
  }).join("\n\n");

  const title = fileName.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  return { text, title, warnings: [], wordCount };
}
