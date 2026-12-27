// Lists that are the same for every visitor, read once for all of them. Searching
// for roofing work takes the database a second or two, so a busy few minutes would
// otherwise queue the same search behind itself until pages stop loading.

import { unstable_cache } from "next/cache";

interface Kept {
  value: Promise<unknown>;
  until: number;
}

const MOST_KEPT = 200;

/** Kept on this server only. readForAll shares an answer between servers. */
export class SharedReads {
  private kept = new Map<string, Kept>();

  constructor(
    private keepMs: number,
    private now: () => number = Date.now,
  ) {}

  /**
   * The answer for `key`, from `read` unless one is kept or already on its way.
   * Callers each get their own copy. A failed read isn't kept.
   */
  async get<T>(key: string, read: () => Promise<T>): Promise<T> {
    const known = this.kept.get(key);
    if (known && known.until > this.now()) {
      return structuredClone((await known.value) as T);
    }
    const value = read();
    this.kept.delete(key);
    this.kept.set(key, { value, until: this.now() + this.keepMs });
    if (this.kept.size > MOST_KEPT) {
      this.kept.delete(this.kept.keys().next().value!);
    }
    try {
      return structuredClone(await value);
    } catch (error) {
      if (this.kept.get(key)?.value === value) this.kept.delete(key);
      throw error;
    }
  }

  clear(): void {
    this.kept.clear();
  }
}

/**
 * Keeps an answer where all of the site's servers find it, for `seconds`. After
 * that the next visitor still gets the old answer at once, while a new one is read
 * for whoever comes later. Put a date in the key to stop an answer going too stale.
 * The answer must survive JSON and stay under 2 MB, or it is read every time.
 */
export function readForAll<T>(
  key: string,
  seconds: number,
  read: () => Promise<T>,
): Promise<T> {
  // Next.js only offers its cache inside a request, so not in tests.
  if (!process.env.NEXT_RUNTIME) return read();
  // A new version of the site may expect a different shape.
  const version = process.env.VERCEL_GIT_COMMIT_SHA ?? "local";
  return unstable_cache(read, [version, key], { revalidate: seconds })();
}
