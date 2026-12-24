import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  sent: [] as Array<{
    to: string;
    subject: string;
    html: string;
    key?: string;
  }>,
  sendError: null as null | { name: string; message: string },
  tenders: [] as Row[],
}));

// Just enough of the Supabase client, kept in memory.
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from(table: string) {
      const rows = () => (db.tables[table] ??= []);
      const tests: Array<(r: Row) => boolean> = [];
      let changes: Row | null = null;
      let single = false;
      const run = () => {
        const hit = rows().filter((r) => tests.every((t) => t(r)));
        if (changes) hit.forEach((r) => Object.assign(r, changes));
        const data = hit.map((r) => ({ ...r }));
        return {
          data: single ? (data[0] ?? null) : data,
          count: hit.length,
          error: null,
        };
      };
      const where = (t: (r: Row) => boolean) => {
        tests.push(t);
        return q;
      };
      const q = {
        select: () => q,
        order: () => q,
        range: () => q,
        limit: () => q,
        eq: (c: string, v: unknown) => where((r) => r[c] === v),
        neq: (c: string, v: unknown) => where((r) => r[c] !== v),
        is: (c: string, v: null) => where((r) => (r[c] ?? null) === v),
        in: (c: string, v: unknown[]) => where((r) => v.includes(r[c])),
        gte: (c: string, v: string) =>
          where((r) => r[c] != null && String(r[c]) >= v),
        maybeSingle: () => {
          single = true;
          return q;
        },
        update: (c: Row) => {
          changes = c;
          return q;
        },
        upsert: (
          given: Row | Row[],
          { onConflict }: { onConflict: string },
        ) => {
          for (const row of [given].flat()) {
            const old = rows().find((r) =>
              onConflict.split(",").every((c) => r[c] === row[c]),
            );
            if (old) Object.assign(old, row);
            else rows().push({ ...row });
          }
          return Promise.resolve({ error: null });
        },
        then: (done: (v: unknown) => unknown) =>
          Promise.resolve(run()).then(done),
      };
      return q;
    },
  }),
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (
        m: { to: string; subject: string; html: string },
        o?: { idempotencyKey?: string },
      ) => {
        if (db.sendError) return { error: db.sendError };
        db.sent.push({ ...m, key: o?.idempotencyKey });
        return { error: null };
      },
    };
  },
}));

vi.mock("@/lib/procurement/data", () => ({
  listOpportunities: async (o: {
    offset: number;
    anyOf: { heritage?: unknown };
  }) => ({
    opportunities: db.tenders
      .filter((t) => o.anyOf.heritage || !t.heritage)
      .slice(o.offset),
  }),
}));

import { sendDailyAlerts } from "@/lib/email-alerts/daily";
import { newTendersMessage } from "@/lib/email-alerts/messages";
import {
  answerFromEmail,
  getEmailAlert,
  getEmailAlertByToken,
  turnOff,
  turnOn,
} from "@/lib/email-alerts/store";

const NOW = new Date("2027-01-10T06:00:00Z");
const EMAIL = "roofer@example.com";

function tender(id: string, more: Row = {}): Row {
  return {
    id,
    title: `Roof ${id}`,
    buyer_name: "Leeds City Council",
    region: "UKE42",
    buyer_region: null,
    source_name: "find-tender",
    value_amount: "250000",
    deadline_at: "2027-02-01T12:00:00Z",
    published_at: "2027-01-09T10:00:00Z",
    created_at: "2027-01-09T23:00:00Z",
    ...more,
  };
}

function subscribe(org: string, more: Row = {}) {
  (db.tables.email_alerts ??= []).push({
    org_id: org,
    email: `${org}@example.com`,
    regions: [],
    token: `token-${org}`,
    status: "on",
    on_since: "2027-01-05T15:00:00Z",
    ...more,
  });
}

const run = (now = NOW) => sendDailyAlerts(now, 0);

beforeEach(() => {
  db.tables = {};
  db.sent = [];
  db.sendError = null;
  db.tenders = [];
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("RESEND_FROM_EMAIL", "jobs@example.com");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://site.example");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the morning email", () => {
  it("sends a new tender once", async () => {
    subscribe("a");
    db.tenders = [tender("1")];
    expect(await run()).toMatchObject({ sent: 1, failed: 0, left: 0 });
    expect(db.sent[0]).toMatchObject({
      to: "a@example.com",
      subject: "New roofing tender: Roof 1",
    });
    await run(new Date("2027-01-11T06:00:00Z"));
    expect(db.sent).toHaveLength(1);
  });

  it("sends nothing on a day with nothing new", async () => {
    subscribe("a");
    expect(await run()).toMatchObject({ subscribers: 1, sent: 0 });
  });

  it("does nothing until an email account is connected", async () => {
    vi.stubEnv("RESEND_FROM_EMAIL", "");
    subscribe("a");
    db.tenders = [tender("1")];
    expect(await run()).toMatchObject({ subscribers: 0, sent: 0 });
  });

  it("leaves out old tenders that were stored again today", async () => {
    subscribe("a");
    db.tenders = [
      // Read again from the source, but published before emails were turned on.
      tender("old", {
        published_at: "2026-12-30T10:00:00Z",
        created_at: "2027-01-10T01:00:00Z",
      }),
      // The notice was reissued with a new date on the same row.
      tender("redated", { created_at: "2026-12-20T10:00:00Z" }),
    ];
    expect((await run()).sent).toBe(0);
  });

  it("leaves out a corrected notice for an old tender", async () => {
    subscribe("a");
    db.tenders = [tender("v2")];
    db.tables.opportunities = [
      {
        ...tender("v1", {
          published_at: "2026-12-20T10:00:00Z",
          created_at: "2026-12-20T23:00:00Z",
        }),
        replaced_by: "v2",
        procurement_stage: "tender",
      },
    ];
    expect((await run()).sent).toBe(0);
    // Early notice of the work doesn't make the tender itself old news.
    db.tables.opportunities[0].procurement_stage = "planning";
    expect((await run()).sent).toBe(1);
  });

  it("doesn't repeat a tender that turns up on another source", async () => {
    subscribe("a");
    db.tenders = [tender("contracts-finder-copy")];
    await run();
    db.tenders = [tender("find-tender")];
    db.tables.opportunities = [
      {
        ...tender("contracts-finder-copy"),
        replaced_by: "find-tender",
        procurement_stage: "tender",
      },
    ];
    await run(new Date("2027-01-11T06:00:00Z"));
    expect(db.sent).toHaveLength(1);
  });

  it("includes a tender dated only by day, from the day emails went on", async () => {
    subscribe("a", { on_since: "2027-01-09T15:00:00Z" });
    db.tenders = [tender("1", { published_at: "2027-01-09T00:00:00Z" })];
    expect((await run()).sent).toBe(1);
  });

  it("keeps to the areas picked, and keeps tenders that don't say where", async () => {
    subscribe("leeds", { regions: ["Yorkshire and the Humber"] });
    subscribe("wales", { regions: ["Wales"] });
    db.tenders = [tender("1")];
    await run();
    expect(db.sent.map((m) => m.to)).toEqual(["leeds@example.com"]);
    db.tenders = [tender("2", { region: null })];
    await run();
    expect(db.sent).toHaveLength(3);
  });

  it("leaves out what each firm said it doesn't want", async () => {
    const firm = (org_id: string, more: Row) => ({
      org_id,
      services: [],
      min_contract_value: null,
      max_contract_value: null,
      excluded_keywords: [],
      excluded_buyers: [],
      ...more,
    });
    subscribe("small");
    subscribe("any");
    db.tables.organisation_profiles = [
      firm("small", { max_contract_value: 30_000 }),
    ];
    db.tenders = [tender("1")];
    await run();
    expect(db.sent.map((m) => m.to)).toEqual(["any@example.com"]);
    expect(db.sent[0].html).not.toContain("We leave out");

    // It is sent later if the firm changes its mind.
    db.tables.organisation_profiles[0].max_contract_value = 500_000;
    await run(new Date("2027-01-11T06:00:00Z"));
    expect(db.sent[1]).toMatchObject({ to: "small@example.com" });
    expect(db.sent[1].html).toContain("We leave out");
  });

  it("sends church and listed building work only to firms that picked it", async () => {
    subscribe("church");
    subscribe("other");
    db.tables.organisation_profiles = [
      {
        org_id: "church",
        services: ["Churches and listed buildings"],
        excluded_keywords: [],
        excluded_buyers: [],
      },
    ];
    db.tenders = [tender("1", { heritage: true })];
    await run();
    expect(db.sent.map((m) => m.to)).toEqual(["church@example.com"]);
  });

  it("skips anyone waiting or off", async () => {
    subscribe("a", { status: "waiting", on_since: null });
    subscribe("b", { status: "off", on_since: null });
    db.tenders = [tender("1")];
    expect((await run()).subscribers).toBe(0);
  });

  it("tries again tomorrow when a send fails", async () => {
    subscribe("a");
    db.tenders = [tender("1")];
    db.sendError = { name: "application_error", message: "down" };
    expect(await run()).toMatchObject({ sent: 0, failed: 1 });
    db.sendError = null;
    expect((await run()).sent).toBe(1);
  });

  it("stops when the account's daily limit is reached", async () => {
    subscribe("a");
    subscribe("b");
    db.tenders = [tender("1")];
    db.sendError = { name: "daily_quota_exceeded", message: "limit" };
    expect(await run()).toMatchObject({ sent: 0, failed: 0, left: 2 });
  });
});

describe("turning emails on and off", () => {
  it("asks the address before sending it anything else", async () => {
    expect(await turnOn("a", EMAIL, ["Wales"])).toBeNull();
    const asked = (await getEmailAlert("a"))!;
    expect(asked.status).toBe("waiting");
    expect(db.sent[0].html).toContain(
      `https://site.example/email-alerts/${asked.token}`,
    );
    const alert = (await getEmailAlertByToken(asked.token))!;
    await answerFromEmail(alert, true);
    expect((await getEmailAlert("a"))!.status).toBe("on");
  });

  it("goes off and on from the site without asking again", async () => {
    await turnOn("a", EMAIL, []);
    await answerFromEmail((await getEmailAlert("a"))!, true);
    await turnOff("a");
    expect((await getEmailAlert("a"))!.status).toBe("off");
    await turnOn("a", EMAIL, []);
    expect((await getEmailAlert("a"))!.status).toBe("on");
    expect(db.sent).toHaveLength(1);
  });

  it("asks again after someone stops from an email", async () => {
    await turnOn("a", EMAIL, []);
    await answerFromEmail((await getEmailAlert("a"))!, true);
    await answerFromEmail((await getEmailAlert("a"))!, false);
    db.tables.email_alerts[0].asked_at = "2026-01-01T00:00:00.000Z";
    await turnOn("a", EMAIL, []);
    expect((await getEmailAlert("a"))!.status).toBe("waiting");
  });

  it("asks a new address and kills the old link", async () => {
    await turnOn("a", EMAIL, []);
    const first = (await getEmailAlert("a"))!;
    await answerFromEmail(first, true);
    db.tables.email_alerts[0].asked_at = "2026-01-01T00:00:00.000Z";
    await turnOn("a", "other@example.com", []);
    expect(await getEmailAlertByToken(first.token)).toBeNull();
    expect((await getEmailAlert("a"))!.status).toBe("waiting");
  });

  it("won't let strangers flood an address", async () => {
    for (const org of ["a", "b", "c"]) await turnOn(org, EMAIL, []);
    expect(await turnOn("d", EMAIL, [])).toMatch(/tomorrow/);
    expect(await turnOn("a", EMAIL, [])).toMatch(/minute/);
    expect(db.sent).toHaveLength(3);
  });

  it("ignores links that aren't ours", async () => {
    expect(await getEmailAlertByToken("nonsense")).toBeNull();
  });
});

describe("what the email says", () => {
  const message = (tenders: Row[]) =>
    newTendersMessage({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tenders: tenders as any,
      regions: ["Wales"],
      tailored: false,
      appUrl: "https://site.example",
      token: "t",
      now: NOW,
    });

  it("gives the place, value, closing date and link", () => {
    const { text } = message([tender("1")]);
    expect(text).toContain("West Yorkshire, Yorkshire and the Humber");
    expect(text).toContain("£250,000 | Closes Mon 1 February");
    expect(text).toContain("https://site.example/opportunities/1");
    expect(text).toContain("https://site.example/email-alerts/t");
  });

  it("counts the days when a tender closes within a week", () => {
    const { text } = message([
      tender("1", { deadline_at: "2027-01-12T12:00:00Z" }),
    ]);
    expect(text).toContain("Closes in 3 days, Tue 12 January");
  });

  it("shows a buyer's title as text, never as a page", () => {
    const { html, subject } = message([
      tender("1", { title: "<img src=x>\n Roof" }),
    ]);
    expect(html).not.toContain("<img src=x>");
    expect(subject).toBe("New roofing tender: <img src=x> Roof");
  });

  it("lists ten and says how many more", () => {
    const { subject, text } = message(
      Array.from({ length: 13 }, (_, i) => tender(String(i))),
    );
    expect(subject).toBe("13 new roofing tenders");
    expect(text).toContain("3 more: https://site.example/opportunities");
  });
});
