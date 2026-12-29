// The safety certificates that carry the SSIP badge. Its member schemes
// recognise each other's checks. Safe-T-Cert is the Construction Employers Federation's,
// in Northern Ireland. Members: ssip.org.uk.

export const SSIP_SCHEME =
  /\b(ssip|chas|safe\s?contractor|smas|acclaim|safe[\s-]?t[\s-]?cert)\b/i;

const ASKS_FOR_CERTIFICATE =
  /\b(?:(?:safety|h&s|ssip)\b[^.]*\b(?:certificat\w*|accreditat\w*|scheme|member\w*|assessment)|(?:certificat\w*|accreditat\w*|member\w*)\b[^.]*\b(?:safety|h&s))\b/i;

/**
 * A line for the AI when a question asks for a safety certificate and the firm's own
 * details name one. It doesn't know that Safe-T-Cert is as good as CHAS, so it left
 * the answer empty. Null for every other question, so their drafts don't change.
 */
export function safetySchemeNote(
  question: string,
  sources: string[],
): string | null {
  if (!SSIP_SCHEME.test(question) && !ASKS_FOR_CERTIFICATE.test(question)) {
    return null;
  }
  if (!sources.some((text) => SSIP_SCHEME.test(text))) return null;
  return "About safety certificates: CHAS, SafeContractor, SMAS, Acclaim and Safe-T-Cert are all SSIP member schemes, which recognise each other's checks. If the source material shows the business holds one of them now, name it, say that it is an SSIP member scheme, and use it to answer. Never say the business holds one the source material doesn't show.";
}
