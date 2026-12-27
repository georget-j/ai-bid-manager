/** Creating an account must keep what someone did as a guest. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const GUEST_EMAIL =
  "guest-11111111-1111-4111-8111-111111111111@ai-bid-manager.vercel.app";
const PASSWORD = "ladder slate gutter";

const mocks = vi.hoisted(() => ({
  visitor: null as null | { id: string; email: string },
  invite: null as null | object,
  createUser: vi.fn(),
  updateUserById: vi.fn(),
  setPasswordAndSignIn: vi.fn(),
  joinByInvite: vi.fn(),
}));

vi.mock("@/lib/supabase-service", () => ({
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
  findInvite: async () => mocks.invite,
  joinByInvite: mocks.joinByInvite,
}));
vi.mock("@/lib/rate-limit", () => ({ tooManyTries: async () => null }));
vi.mock("@/lib/recovery", () => ({ issueRecoveryCode: async () => "CODE" }));
vi.mock("@/lib/password", () => ({ passwordProblem: async () => null }));
vi.mock("@/lib/sign-in", async (original) => ({
  ...(await original<object>()),
  setPasswordAndSignIn: mocks.setPasswordAndSignIn,
}));

import { POST } from "@/app/api/auth/signup/route";

const signUp = (more = {}) =>
  POST(
    new Request("https://site.test", {
      method: "POST",
      body: JSON.stringify({
        email: "Dan@Example.com",
        password: PASSWORD,
        ...more,
      }),
    }) as unknown as NextRequest,
  );

beforeEach(() => {
  const result = { data: { user: { id: "u1", email: "x" } }, error: null };
  mocks.createUser.mockReset().mockResolvedValue(result);
  mocks.updateUserById.mockReset().mockResolvedValue(result);
  mocks.setPasswordAndSignIn.mockReset().mockResolvedValue({ user: {} });
  mocks.joinByInvite.mockReset();
  mocks.visitor = { id: "guest-1", email: GUEST_EMAIL };
  mocks.invite = null;
});

describe("signing up", () => {
  it("turns a guest into the new account", async () => {
    const res = await signUp();
    expect(await res.json()).toEqual({ ok: true, recoveryCode: "CODE" });
    expect(mocks.updateUserById).toHaveBeenCalledWith("guest-1", {
      email: "dan@example.com",
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { is_guest: false },
    });
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it("starts fresh for an invited colleague, so they join the team", async () => {
    mocks.invite = { id: "i1" };
    await signUp({ invite: "token" });
    expect(mocks.createUser).toHaveBeenCalled();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.joinByInvite).toHaveBeenCalledWith(
      { id: "i1" },
      "u1",
      "dan@example.com",
    );
  });

  it("makes nothing when an invitation isn't good", async () => {
    expect((await signUp({ invite: "token" })).status).toBe(400);
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("never changes an account that isn't a guest's", async () => {
    mocks.visitor = { id: "u9", email: "someone@example.com" };
    await signUp();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });
});
