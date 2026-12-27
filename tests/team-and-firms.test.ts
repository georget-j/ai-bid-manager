/** Who can run a firm, and that every account gets one of its own. */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  orgs: [] as Record<string, unknown>[],
  org_memberships: [] as Record<string, unknown>[],
}));

/** Just enough of Supabase: insert, upsert and single-column filters. */
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from(table: "orgs" | "org_memberships") {
      let rows = db[table];
      let error: { code: string; message: string } | null = null;
      const add = (row: Row) => {
        if (table === "orgs" && rows.some((r) => r.slug === row.slug)) {
          error = { code: "23505", message: "duplicate" };
          return chain;
        }
        const made = { id: `${table}-${rows.length}`, ...row };
        db[table].push(made);
        rows = [made];
        return chain;
      };
      const one = async () => ({ data: error ? null : (rows[0] ?? null), error });
      const chain = {
        insert: add,
        upsert: add,
        update: () => chain,
        select: () => chain,
        limit: () => chain,
        like: () => chain,
        eq: (column: string, value: unknown) => {
          rows = rows.filter((r) => r[column] === value);
          return chain;
        },
        single: one,
        maybeSingle: one,
        then: (done: (result: object) => unknown) =>
          done({ data: rows, error }),
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase-server", () => ({ getAuthUser: vi.fn() }));

import { canManageRole, getOrCreateOrgForUser } from "@/lib/org";

beforeEach(() => {
  db.orgs = [];
  db.org_memberships = [];
});

describe("a firm for every account", () => {
  it("keeps apart emails that differ only in punctuation", async () => {
    const dot = await getOrCreateOrgForUser("u1", "tom.lee@example.com");
    const dash = await getOrCreateOrgForUser("u2", "tom-lee@example.com");
    expect(dot).not.toBe(dash);
    expect(db.org_memberships.map((m) => m.org_id)).toEqual([dot, dash]);
  });

  it("gives someone who left their firm a new one", async () => {
    const first = await getOrCreateOrgForUser("u1", "tom@example.com");
    db.org_memberships = [];
    expect(await getOrCreateOrgForUser("u1", "tom@example.com")).not.toBe(first);
  });
});

describe("who can manage whom", () => {
  it("leaves owners to owners", () => {
    expect(canManageRole("owner", "owner")).toBe(true);
    expect(canManageRole("admin", "owner")).toBe(false);
    expect(canManageRole("admin", "admin")).toBe(true);
    expect(canManageRole("member", "member")).toBe(false);
    expect(canManageRole(null, "member")).toBe(false);
  });
});
