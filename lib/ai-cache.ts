// Prompt caching. OpenAI keeps the start of a prompt for 30 minutes and charges a
// tenth of the price to read it again. Its newer models charge a quarter extra to keep
// one, and unless told otherwise they keep the whole of every prompt, nearly all of
// which are never sent twice. So nothing is kept except up to where a prompt says
// CACHE_TO_HERE.
// https://developers.openai.com/api/docs/guides/prompt-caching

/**
 * Put this in a prompt after a part that will be sent again, word for word, within half
 * an hour. Everything before it has to match, so what changes goes after it. It is
 * taken out before OpenAI sees it. Under about 800 words it does nothing.
 */
export const CACHE_TO_HERE = "\u0002cache-to-here\u0002";

/** OpenAI keeps at most four for each request. */
const MAX_MARKS = 4;

type Body = Record<string, unknown>;
type Part = { type?: string; text?: string };

/** Only these take instructions about what to keep. Older ones refuse the request. */
export function takesCacheMarks(model: unknown): boolean {
  const version = /^gpt-(\d+)(?:\.(\d+))?/.exec(String(model));
  if (!version) return false;
  const [major, minor] = [Number(version[1]), Number(version[2] ?? 0)];
  return major > 5 || (major === 5 && minor >= 6);
}

/** A request to OpenAI with its marks turned into cache breakpoints, or taken out. */
export function withCaching(body: Body, useMarks = true): Body {
  // Chat Completions has `messages` and the Responses API has `input`.
  const key = body.messages ? "messages" : "input";
  const type = body.messages ? "text" : "input_text";
  const explicit = useMarks && takesCacheMarks(body.model);
  let marks = 0;

  const split = (part: Part): Part[] => {
    if (!part.text?.includes(CACHE_TO_HERE)) return [part];
    const pieces = part.text.split(CACHE_TO_HERE);
    if (!explicit) return [{ ...part, text: pieces.join("") }];
    return pieces.flatMap((text, i) => {
      if (!text) return [];
      const marked = i < pieces.length - 1 && marks++ < MAX_MARKS;
      return {
        ...part,
        text,
        ...(marked && { prompt_cache_breakpoint: { mode: "explicit" } }),
      };
    });
  };

  const messages = body[key];
  return {
    ...body,
    ...(typeof messages === "string" && {
      [key]: messages.replaceAll(CACHE_TO_HERE, ""),
    }),
    ...(Array.isArray(messages) && {
      [key]: messages.map((message: { content?: string | Part[] }) => {
        const { content } = message;
        if (typeof content === "string") {
          if (!content.includes(CACHE_TO_HERE)) return message;
          const parts = split({ type, text: content });
          return {
            ...message,
            content: explicit ? parts : parts[0].text,
          };
        }
        return Array.isArray(content)
          ? { ...message, content: content.flatMap(split) }
          : message;
      }),
    }),
    ...(explicit && { prompt_cache_options: { mode: "explicit" } }),
  };
}
