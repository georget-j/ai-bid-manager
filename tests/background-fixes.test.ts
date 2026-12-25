import { beforeEach, describe, expect, it, vi } from "vitest";

// One fake database: rows by table, and a note of every request made.
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  requests: [] as { table: string; op: string; args: unknown[] }[],
  sent: [] as { to: string; subject: string; html: string; text: string }[],
  operator: null as Response | null,
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from(table: string) {
      let rows = [...(h.tables[table] ?? [])];
      const note = (op: string, args: unknown[]) =>
        h.requests.push({ table, op, args });
      const query = {
        select: () => query,
        order: () => query,
        limit: () => query,
        range: () => query,
        is: (c: string, v: unknown) => keep((r) => (r[c] ?? null) === v),
        eq: (c: string, v: unknown) => keep((r) => r[c] === v),
        lt: (c: string, v: string) =>
          keep((r) => r[c] != null && String(r[c]) < v),
        in: (c: string, v: unknown[]) => {
          note("in", v);
          return keep((r) => v.includes(r[c]));
        },
        not: (c: string, _op: string, v: string) => {
          note("not", [v]);
          return keep((r) => !v.includes(`"${r[c]}"`));
        },
        upsert: async (v: unknown[]) => {
          note("upsert", v);
          return { error: null };
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (done: (v: unknown) => unknown) =>
          Promise.resolve({
            data: rows,
            count: rows.length,
            error: null,
          }).then(done),
      };
      function keep(test: (r: Record<string, unknown>) => boolean) {
        rows = rows.filter(test);
        return query;
      }
      return query;
    },
  }),
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (message: (typeof h.sent)[number]) => {
        h.sent.push(message);
        return { error: null };
      },
    };
  },
}));

vi.mock("@/lib/admin-auth", () => ({
  requireOperator: async () => h.operator,
}));

import { matchAlertsForGrants, matchesGrantRule } from "@/lib/grants/alerts";
import { getFunderProfile, listGrants } from "@/lib/grants/data";
import { sendDeadlineDigest } from "@/lib/grants/deadlines";
import { locationLine } from "@/lib/events/location";
import { dispatchReviewNotification } from "@/lib/notifications";
import {
  matchAlertsForOpportunities,
  matchesRule,
} from "@/lib/procurement/alerts";
import { reviewerFor } from "@/lib/reviewers";

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const rule = {
  id: "rule",
  org_id: "firm",
  enabled: true,
  keywords: ["roof"],
  cpv_codes: [],
  regions: [],
  buyers: [],
  stages: [] as string[],
  min_value: null,
  max_value: null,
};
const job = {
  title: "Roof repairs",
  procurement_stage: "tender",
  status: "active",
  deadline_at: at(9),
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const any = (v: unknown) => v as any;

beforeEach(() => {
  h.tables = {};
  h.requests = [];
  h.sent = [];
  h.operator = null;
  vi.stubEnv("RESEND_API_KEY", "test");
  vi.stubEnv("RESEND_FROM_EMAIL", "hello@example.com");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.com");
  vi.stubEnv("DEMO_MODE", "false");
});

describe("saved searches", () => {
  it("asks for a big update in groups", async () => {
    const ids = Array.from({ length: 450 }, (_, i) => `id-${i}`);
    h.tables.alert_rules = [rule];
    h.tables.opportunities = ids.map((id) => ({ ...job, id }));
    h.tables.grants = ids.map((id) => ({
      id,
      title: "Roof grant",
      status: "open",
    }));
    expect(await matchAlertsForOpportunities(ids)).toEqual({ matched: 450 });
    expect(await matchAlertsForGrants(ids)).toEqual({ matched: 450 });
    const asked = h.requests.filter((r) => r.op === "in");
    expect(asked).toHaveLength(10);
    expect(Math.max(...asked.map((r) => r.args.length))).toBe(100);
  });

  it("only finds open work unless a stage was chosen", () => {
    const finds = (changes: object, r = rule) =>
      matchesRule(any({ ...job, ...changes }), any(r));
    expect(finds({})).toBe(true);
    expect(finds({ deadline_at: null })).toBe(true);
    expect(finds({ status: "planned", procurement_stage: "planning" })).toBe(
      true,
    );
    expect(finds({ procurement_stage: "award" })).toBe(false);
    expect(finds({ status: "closed" })).toBe(false);
    expect(finds({ deadline_at: at(-1) })).toBe(false);
    expect(
      finds({ procurement_stage: "award" }, { ...rule, stages: ["award"] }),
    ).toBe(true);
  });

  it("leaves out grants nobody can apply for", () => {
    const finds = (changes: object) =>
      matchesGrantRule(
        any({ title: "Roof grant", status: "open", ...changes }),
        any(rule),
      );
    expect(finds({})).toBe(true);
    expect(finds({ status: "awarded" })).toBe(false);
    expect(finds({ deadline_at: at(-1) })).toBe(false);
  });
});

describe("grants from a source we can't read any more", () => {
  beforeEach(() => {
    h.tables.grant_sources = [
      { name: "old", last_successful_sync_at: at(-190) },
      { name: "new", last_successful_sync_at: at(-1) },
      { name: "uploads", last_successful_sync_at: null },
    ];
    h.tables.grants = ["old", "new", "uploads"].map((source_name) => ({
      id: source_name,
      source_name,
      title: source_name,
      funder_name: "Funder",
      status: "open",
    }));
  });
  const ids = async () => (await listGrants({})).grants.map((g) => g.id);

  it("are hidden until it is read again", async () => {
    expect(await ids()).toEqual(["new", "uploads"]);
    h.tables.grant_sources[0].last_successful_sync_at = at(0);
    expect(await ids()).toEqual(["old", "new", "uploads"]);
  });

  it("don't count as open on the funder's page", async () => {
    const funder = await getFunderProfile("Funder");
    expect(funder?.openCount).toBe(2);
    expect(funder?.grants.map((g) => g.id)).toEqual(["new", "uploads"]);
  });
});

describe("emails", () => {
  const people = [
    { org_id: "firm", email: "mate@example.com", role: "member" },
    { org_id: "firm", email: "boss@example.com", role: "owner" },
    { org_id: "guests", email: "x@anonymous.local", role: "owner" },
  ];
  const agreed = {
    org_id: "firm",
    email: "Boss@example.com",
    status: "on",
    token: "secret",
  };
  const review = (assigned_to: string) =>
    dispatchReviewNotification({
      orgId: "firm",
      reviewRequest: any({ id: "r1", assigned_to, topic: "general" }),
      routingConfig: any({ preferred_channel: "email" }),
      questionText: "How do you <b>work</b> at height?",
      executiveSummary: "With scaffold.",
      rfpTitle: "School roof",
    });

  it("choose a reviewer from the firm, never a stranger", async () => {
    h.tables.org_memberships = people;
    expect(await reviewerFor("firm", "legal@stranger.example")).toBe(
      "boss@example.com",
    );
    expect(await reviewerFor("firm", "MATE@example.com")).toBe(
      "mate@example.com",
    );
    expect(await reviewerFor("firm", null, "boss@example.com")).toBeNull();
    expect(await reviewerFor("guests", "legal@stranger.example")).toBeNull();
  });

  it("ask for a check only at an address that agreed", async () => {
    await review("boss@example.com");
    expect(h.sent).toHaveLength(0);
    h.tables.email_alerts = [agreed];
    await review("legal@stranger.example");
    expect(h.sent).toHaveLength(0);
    await review("boss@example.com");
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0].html).toContain("&lt;b&gt;work");
    expect(h.sent[0].html).toContain("https://example.com/review/r1");
    expect(h.sent[0].html).toContain("/email-alerts/secret");
  });

  it("remind about grants only at an address that agreed", async () => {
    const grant = {
      draftId: "d1",
      title: "Roofs & <i>towers</i>",
      funder: null,
      deadlineAt: at(1),
      daysLeft: 1,
    };
    h.tables.email_alerts = [{ ...agreed, status: "waiting" }];
    expect(await sendDeadlineDigest("firm", [grant])).toBe(false);
    h.tables.email_alerts = [agreed];
    expect(await sendDeadlineDigest("firm", [grant])).toBe(true);
    expect(h.sent[0].subject).toBe("1 grant deadline coming up");
    expect(h.sent[0].html).toContain("Roofs &amp; &lt;i&gt;towers");
    expect(h.sent[0].html).toContain("1 day left");
    expect(h.sent[0].text).toContain("Stop these emails");
  });
});

it("refuses source details to anyone but an operator", async () => {
  h.operator = new Response(null, { status: 403 });
  for (const route of [
    await import("@/app/api/sources/route"),
    await import("@/app/api/grant-sources/route"),
    await import("@/app/api/event-sources/route"),
  ]) {
    expect((await route.GET()).status).toBe(403);
  }
  expect(h.requests).toHaveLength(0);
});

it("doesn't put a UK venue in Continental Europe", () => {
  const event = (changes: object) =>
    locationLine(
      any({ is_virtual: false, region: "Continental Europe", ...changes }),
    );
  expect(event({ venue_name: "London" })).toBe("London");
  expect(event({ venue_name: "Hall", city: "Dublin" })).toBe("Hall, Dublin");
  expect(event({ venue_name: "Hall", region: "Scotland" })).toBe(
    "Hall, Scotland",
  );
  expect(event({})).toBe("Continental Europe");
});
