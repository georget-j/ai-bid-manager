// Matching the words a business uses against notice text. Terms match from the
// start of a word, so "roof" finds "roofing" and "re-roofing" but not
// "waterproof", and "gates" doesn't match "mitigates".

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function mentionsTerm(text: string, term: string): boolean {
  const t = term.trim();
  if (!t) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(t)}`, "iu").test(text);
}

const MAX_TITLE_TERMS = 25;

/** Terms worth searching titles for: distinct, and long enough to mean something. */
export function titleSearchTerms(terms: string[]): string[] {
  const seen = new Set<string>();
  for (const term of terms) {
    const t = term.trim().toLowerCase();
    if (t.length >= 3) seen.add(t);
  }
  return [...seen].slice(0, MAX_TITLE_TERMS);
}

/**
 * A PostgREST filter on a regular expression written for JavaScript. Postgres
 * spells a word boundary \y. Quoting is the same as below.
 */
export function patternFilter(column: string, pattern: string): string {
  const sql = pattern.replaceAll("\\b", "\\y");
  return `${column}.imatch."${sql.replace(/[\\"]/g, "\\$&")}"`;
}

/** PostgREST filters for a TenderFilter's trade, for a query's `or`. */
export function tradeFilters(filter: {
  cpvPrefixes: string[];
  titleTerms: string[];
  described?: { cpvPrefixes: string[]; roofWork: string };
}): string[] {
  const under = (p: string) => `cpv_search.ilike."% ${p}%"`;
  const { described } = filter;
  return [
    ...filter.cpvPrefixes.map(under),
    ...filter.titleTerms.flatMap((t) => [
      titleTermFilter(t),
      titleTermFilter(t, "lot_titles"),
    ]),
    ...(described
      ? [
          `and(or(${described.cpvPrefixes.map(under).join(",")}),${patternFilter("description", described.roofWork)})`,
        ]
      : []),
  ];
}

/**
 * The same rule as mentionsTerm, as a PostgREST filter on a column. \m is
 * Postgres's start-of-word. Inside PostgREST's quoted values, backslashes and
 * quotes are escaped with a backslash.
 */
export function titleTermFilter(
  term: string,
  column: "title" | "lot_titles" = "title",
): string {
  const pattern = `\\m${escapeRegExp(term)}`;
  return `${column}.imatch."${pattern.replace(/[\\"]/g, "\\$&")}"`;
}
