import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  admins: [] as string[],
  asked: 0,
  error: null as { message: string } | null,
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          maybeSingle: async () => {
            db.asked++;
            const found = !db.error && db.admins.includes(id);
            return { data: found ? { user_id: id } : null, error: db.error };
          },
        }),
      }),
    }),
  }),
}));

import { isAdminUser } from "@/lib/admin-users";

const user = (id: string, metadata = {}) =>
  ({
    id,
    email: "boss@example.com",
    user_metadata: metadata,
  }) as unknown as Parameters<typeof isAdminUser>[0];

const guest = {
  id: "a",
  email: "guest-11111111-1111-4111-8111-111111111111@ai-bid-manager.vercel.app",
} as unknown as Parameters<typeof isAdminUser>[0];

describe("isAdminUser", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_EMAILS", "boss@example.com");
    Object.assign(db, { admins: ["a"], asked: 0, error: null });
  });

  it("goes by the account, not its email address", async () => {
    expect(await isAdminUser(user("a"))).toBe(true);
    expect(await isAdminUser(user("b"))).toBe(false);
  });

  it("ignores what people can write on their own account", async () => {
    expect(await isAdminUser(user("b", { is_admin: true }))).toBe(false);
  });

  it("says no to guests and visitors without asking the database", async () => {
    expect(await isAdminUser(null)).toBe(false);
    expect(await isAdminUser(guest)).toBe(false);
    expect(db.asked).toBe(0);
  });

  it("says no when the list can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.error = { message: "down" };
    expect(await isAdminUser(user("a"))).toBe(false);
  });
});
