/** Names roofing, not "all under one roof". */
export function mentionsRoofing(text: string): boolean {
  return /\b(?:re-?)?roof(?:s|ing|ers?|lines?|works?)?\b/i.test(
    text.replace(/under (?:one|the same|a single) roof/gi, ""),
  );
}
