// Lists that are the same for every visitor, read once for all of them. Searching
// for roofing work takes the database a second or two, so a busy few minutes would
// otherwise queue the same search behind itself until pages stop loading.

interface Kept {
  value: Promise<unknown>;
  until: number;
}

const MOST_KEPT = 200;

/** Kept on this server only, so another server may be a few minutes apart. */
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
