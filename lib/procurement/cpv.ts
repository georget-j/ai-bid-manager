// CPV codes are a hierarchy written as 8 digits padded with zeros:
//   45000000 Construction work
//     45260000 Roof works and other special trade construction works
//       45262100 Scaffolding work
//         45262120 Scaffolding erection work
// Buyers publish at any level, so comparing whole codes misses most real
// matches. Everything that compares CPV codes goes through this file.

/** The meaningful digits: "45262100-2" → "452621". Never shorter than a division. */
export function cpvPrefix(code: string): string {
  const digits = code.split("-")[0].replace(/\D/g, "");
  if (digits.length < 2) return "";
  return digits.slice(0, 2) + digits.slice(2).replace(/0+$/, "");
}

/**
 * How a notice's code relates to a code the business chose:
 *   "within"  – the same work, or a more specific kind of it
 *   "broader" – a wider category that includes it (a "Roof works" notice for a
 *               scaffolder). Division-level codes such as 45000000 don't count:
 *               they'd match every trade.
 */
export function compareCpv(
  noticeCode: string,
  targetCode: string,
): "within" | "broader" | null {
  const notice = cpvPrefix(noticeCode);
  const target = cpvPrefix(targetCode);
  if (!notice || !target) return null;
  if (notice.startsWith(target)) return "within";
  if (notice.length > 2 && target.startsWith(notice)) return "broader";
  return null;
}

/** Splits a notice's codes by how they relate to any of the target codes. */
export function matchCpvCodes(
  noticeCodes: string[],
  targetCodes: string[],
): { within: string[]; broader: string[] } {
  const within: string[] = [];
  const broader: string[] = [];
  for (const code of noticeCodes) {
    const relations = targetCodes.map((t) => compareCpv(code, t));
    if (relations.includes("within")) within.push(code);
    else if (relations.includes("broader")) broader.push(code);
  }
  return { within, broader };
}

/**
 * Code prefixes that find every notice compareCpv would match: the target and
 * everything beneath it, plus the exact 8-digit form of each wider category.
 */
export function cpvSearchPrefixes(targetCodes: string[]): string[] {
  const out = new Set<string>();
  for (const code of targetCodes) {
    const prefix = cpvPrefix(code);
    if (!prefix) continue;
    out.add(prefix);
    for (let len = 3; len < prefix.length; len++) {
      out.add(prefix.slice(0, len).padEnd(8, "0"));
    }
  }
  return [...out];
}
