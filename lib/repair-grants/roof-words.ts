import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { mentionsTerm } from "@/lib/procurement/terms";

const FIGURE_OF_SPEECH =
  /\b(under|beneath) (the )?(one|same|a single) roof\b|\broof ?tops?\b|\braise the roof\b/gi;

export function mentionsRoof(text: string): boolean {
  const plain = text.replace(FIGURE_OF_SPEECH, " ");
  return FOCUS_TENDER_FILTER.titleTerms.some((t) => mentionsTerm(plain, t));
}

/** "ROOF REPLACEMENT PHASE 2" as "Roof replacement phase 2". */
export function calm(text: string): string {
  return text === text.toUpperCase()
    ? text[0] + text.slice(1).toLowerCase()
    : text;
}
