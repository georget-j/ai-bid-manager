import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { NAV_OPERATOR } from "@/components/nav-items";
import { isGuest, newGuestEmail } from "@/lib/guest";
import { passwordProblem } from "@/lib/password";
import { newCode, tidyCode } from "@/lib/recovery";
import {
  adminCodeIsFresh,
  cameByLink,
  owesCode,
  readProof,
} from "@/lib/session";

vi.mock("@/lib/supabase-service", () => ({ getServiceSupabase: vi.fn() }));

const auth = vi.hoisted(() => ({
  user: null as null | object,
  token: "",
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: auth.user } }),
      getSession: async () => ({
        data: { session: { access_token: auth.token } },
      }),
    },
  }),
}));

import { middleware } from "@/middleware";

const now = Math.floor(Date.now() / 1000);
const token = (claims: object) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;
const phoneOn = {
  factors: [{ status: "verified" }],
} as unknown as Parameters<typeof owesCode>[0];

afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(auth, { user: null, token: "" });
});

describe("what a session proves", () => {
  it("owes a phone code until one is given", () => {
    expect(owesCode(phoneOn, readProof(token({ aal: "aal1" })))).toBe(true);
    expect(owesCode(phoneOn, readProof(token({ aal: "aal2" })))).toBe(false);
    expect(owesCode({ factors: [] }, readProof(token({})))).toBe(false);
  });

  it("proves nothing when it can't be read", () => {
    for (const bad of [undefined, "", "a.b.c", "nonsense"]) {
      expect(readProof(bad)).toEqual({ strong: false, codeAt: 0, linkAt: 0 });
    }
  });

  it("asks admins again after a day", () => {
    const at = (ago: number) =>
      readProof(
        token({ aal: "aal2", amr: [{ method: "totp", timestamp: now - ago }] }),
      );
    expect(adminCodeIsFresh(at(3600))).toBe(true);
    expect(adminCodeIsFresh(at(25 * 3600))).toBe(false);
  });

  it("only counts an emailed link for a few minutes, and never a password", () => {
    const by = (method: string, ago: number) =>
      readProof(token({ amr: [{ method, timestamp: now - ago }] }));
    expect(cameByLink(by("recovery", 60))).toBe(true);
    expect(cameByLink(by("recovery", 3600))).toBe(false);
    expect(cameByLink(by("password", 60))).toBe(false);
  });
});

describe("guests", () => {
  it("are told by their address, not by a label they can edit", () => {
    expect(isGuest({ email: newGuestEmail() })).toBe(true);
    expect(isGuest({ email: "dan@example.com" })).toBe(false);
    expect(isGuest(null)).toBe(false);
  });
});

describe("passwords", () => {
  const list = (body: string) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body)),
    );
  // The SHA-1 of "ladder slate gutter", without its first five characters.
  const REST = "7E00F8E4192510AE4ED66783F2114C467E1";

  it("are refused when short, repeated or made from the email", async () => {
    list("");
    expect(await passwordProblem("ladder", "d@x.com")).toMatch(/12/);
    expect(await passwordProblem("a".repeat(20), "d@x.com")).toMatch(/guess/);
    expect(await passwordProblem("harbour-roofing-1", "harbour@x.com")).toMatch(
      /guess/,
    );
    expect(await passwordProblem("é".repeat(40), "d@x.com")).toMatch(/long/);
  });

  it("are refused when stolen before, and only part of the hash is sent", async () => {
    list(`0000\r\n${REST}:12\r\n`);
    expect(await passwordProblem("ladder slate gutter", "d@x.com")).toMatch(
      /stolen/,
    );
    expect(vi.mocked(fetch).mock.calls[0][0]).toMatch(/range\/[0-9A-F]{5}$/);
    list(`${REST}:0\r\n`);
    expect(await passwordProblem("ladder slate gutter", "d@x.com")).toBeNull();
  });

  it("are allowed when the list can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await passwordProblem("ladder slate gutter", "d@x.com")).toBeNull();
  });
});

describe("recovery codes", () => {
  it("survive being typed badly", () => {
    const code = newCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(tidyCode(` ${code.toLowerCase().replace(/-/g, " ")} `)).toBe(
      code.replace(/-/g, ""),
    );
    expect(tidyCode("OIL00-00000-00000-00000")).toBe("01100000000000000000");
    expect(tidyCode("short")).toBeNull();
    expect(tidyCode(null)).toBeNull();
  });
});

describe("the front door", () => {
  const visit = (path: string, init: { method?: string; origin?: string } = {}) =>
    middleware(
      new NextRequest(`https://site.test${path}`, {
        method: init.method,
        headers: init.origin ? { origin: init.origin } : {},
      }),
    );

  it("offers sign-in, then the page they wanted", async () => {
    const res = await visit("/opportunities?q=slate");
    expect(res.headers.get("location")).toBe(
      "https://site.test/login?next=%2Fopportunities%3Fq%3Dslate",
    );
    expect((await visit("/api/profile")).status).toBe(401);
  });

  it("guards an API address that looks like a picture", async () => {
    expect((await visit("/api/clients/a.png")).status).toBe(401);
    expect((await visit("/icon.svg")).status).toBe(200);
  });

  it("holds back someone who still owes a phone code", async () => {
    Object.assign(auth, { user: phoneOn, token: token({ aal: "aal1" }) });
    expect((await visit("/api/profile")).status).toBe(401);
    expect((await visit("/pipeline")).headers.get("location")).toContain(
      "/login/code",
    );
    auth.token = token({ aal: "aal2" });
    expect((await visit("/pipeline")).status).toBe(200);
  });

  it("refuses posts from other websites, signing in included", async () => {
    const post = (path: string) =>
      visit(path, { method: "POST", origin: "https://evil.example" });
    expect((await post("/api/auth/login")).status).toBe(403);
    expect((await post("/api/email-alerts/abc")).status).toBe(200);
  });

  it("has a check on every page for running the site", () => {
    for (const { href } of NAV_OPERATOR) {
      const files = ["layout.tsx", "page.tsx"]
        .map((name) => join(process.cwd(), "app", href, name))
        .filter(existsSync)
        .map((file) => readFileSync(file, "utf8"));
      expect(files.join(), href).toContain(`requireOperatorPage("${href}")`);
    }
  });
});
