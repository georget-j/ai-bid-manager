/** Creating an account must keep what someone did as a guest. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  visitor: null as null | { id: string; user_metadata: object },
  invited: false,
  createUser: vi.fn(),
  updateUserById: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getServiceSupabase: () => ({
    auth: {
      admin: {
        createUser: mocks.createUser,
        updateUserById: mocks.updateUserById,
      },
    },
  }),
}));
vi.mock("@/lib/supabase-server", () => ({
  getAuthUser: async () => mocks.visitor,
}));
vi.mock("@/lib/org", () => ({
  hasPendingInvite: async () => mocks.invited,
  getOrCreateOrgForUser: async () => "org-1",
}));

import { POST } from "@/app/api/auth/signup/route";

const signUp = () =>
  POST(
    new Request("https://site.test", {
      method: "POST",
      body: JSON.stringify({ email: "Dan@Example.com", password: "12345678" }),
    }) as unknown as NextRequest,
  );

beforeEach(() => {
  const result = { data: { user: { id: "u1", email: "x" } }, error: null };
  mocks.createUser.mockReset().mockResolvedValue(result);
  mocks.updateUserById.mockReset().mockResolvedValue(result);
  mocks.visitor = { id: "guest-1", user_metadata: { is_guest: true } };
  mocks.invited = false;
});

describe("signing up", () => {
  it("turns a guest into the new account", async () => {
    expect((await signUp()).status).toBe(200);
    expect(mocks.updateUserById).toHaveBeenCalledWith("guest-1", {
      email: "dan@example.com",
      password: "12345678",
      email_confirm: true,
      user_metadata: { is_guest: false },
    });
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it("starts fresh for an invited colleague, so they join the team", async () => {
    mocks.invited = true;
    await signUp();
    expect(mocks.createUser).toHaveBeenCalled();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("never changes an account that isn't a guest's", async () => {
    mocks.visitor = { id: "u9", user_metadata: {} };
    await signUp();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });
});
