/** Sends JSON to one of our own routes, from the browser. */
export async function send<T = object>(
  url: string,
  body: object = {},
  method: "POST" | "PUT" | "DELETE" = "POST",
): Promise<{ data: T; error: null } | { data: Partial<T>; error: string }> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok
      ? { data, error: null }
      : {
          data,
          error: data.error ?? "Something went wrong. Try again in a minute.",
        };
  } catch {
    return {
      data: {},
      error: "We couldn't reach the site. Check your connection and try again.",
    };
  }
}
