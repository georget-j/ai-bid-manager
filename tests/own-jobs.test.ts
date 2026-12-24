import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { londonParts, londonTimeToIso } from "@/lib/dates";
import {
  EMPTY_OWN_JOB,
  OWN_JOB_CPV,
  OwnJobSchema,
  ownJobLabel,
  parseValue,
  toOwnJobForm,
  toOwnJobRow,
} from "@/lib/own-jobs";
import { isRoofingTender } from "@/lib/response-preset";
import type { OpportunityRow } from "@/lib/procurement/types";

const mocks = vi.hoisted(() => ({
  getRequestOrgId: vi.fn(),
  row: {} as Record<string, unknown>,
}));
vi.mock("@/lib/org", () => ({ getRequestOrgId: mocks.getRequestOrgId }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ single: async () => ({ data: mocks.row, error: null }) }),
      }),
    }),
  }),
}));

const typed = { ...EMPTY_OWN_JOB, title: "Re-slate the chapel" };

describe("UK time", () => {
  it("allows for summer time", () => {
    expect(londonTimeToIso("2026-07-01", "12:00")).toBe(
      "2026-07-01T11:00:00.000Z",
    );
    expect(londonTimeToIso("2026-12-01", "12:00")).toBe(
      "2026-12-01T12:00:00.000Z",
    );
    expect(londonParts("2026-07-01T23:30:00Z")).toEqual({
      date: "2026-07-02",
      time: "00:30",
    });
  });
});

describe("the form", () => {
  it("needs only a name", () => {
    expect(OwnJobSchema.safeParse(typed).success).toBe(true);
    expect(OwnJobSchema.safeParse({ ...typed, title: "  " }).success).toBe(
      false,
    );
  });

  it("reads a value the way people write one", () => {
    expect(parseValue("£30,000")).toBe(30000);
    expect(parseValue("30k")).toBe(30000);
    expect(parseValue("1.2m")).toBe(1200000);
    expect(parseValue("")).toBeNull();
    expect(parseValue("about thirty")).toBeNaN();
    expect(
      OwnJobSchema.safeParse({ ...typed, value: "about thirty" }).success,
    ).toBe(false);
  });

  it("refuses a date that doesn't exist, and a time without a date", () => {
    for (const bad of [
      { deadlineDate: "2026-02-30" },
      { deadlineTime: "12:00" },
    ]) {
      expect(OwnJobSchema.safeParse({ ...typed, ...bad }).success).toBe(false);
    }
  });

  it("comes back as it was typed", () => {
    const form = {
      ...typed,
      buyer: "Marsh & Co",
      kind: "framework" as const,
      framework: "LHC RS5",
      contact: "Sam, 01632 960000",
      deadlineDate: "2027-07-01",
      value: "30,000",
      place: "Bootle",
      description: "Price by Friday",
    };
    const saved = toOwnJobRow(OwnJobSchema.parse(form));
    expect(toOwnJobForm(saved as unknown as OpportunityRow)).toEqual(form);
    expect(ownJobLabel(saved.own_job)).toBe("Framework job");
  });

  it("drops the framework when the job didn't come through one", () => {
    const saved = toOwnJobRow(
      OwnJobSchema.parse({ ...typed, kind: "architect", framework: "RS5" }),
    );
    expect(saved.own_job.framework).toBeNull();
  });

  it("gets the roofing headings whatever the job is called", () => {
    expect(
      isRoofingTender({ title: "North aisle", cpv_codes: [OWN_JOB_CPV] }),
    ).toBe(true);
  });
});

describe("who can see an own job", () => {
  beforeEach(() => mocks.getRequestOrgId.mockReset());

  it("is only the firm that added it", async () => {
    const { getOpportunity } = await import("@/lib/procurement/data");
    mocks.row = { id: "job", added_by_org_id: "firm-a" };
    mocks.getRequestOrgId.mockResolvedValue("firm-b");
    expect(await getOpportunity("job")).toBeNull();
    mocks.getRequestOrgId.mockResolvedValue(null);
    expect(await getOpportunity("job")).toBeNull();
    mocks.getRequestOrgId.mockResolvedValue("firm-a");
    expect(await getOpportunity("job")).not.toBeNull();
    mocks.row = { id: "notice", added_by_org_id: null };
    mocks.getRequestOrgId.mockResolvedValue("firm-b");
    expect(await getOpportunity("notice")).not.toBeNull();
  });

  it("holds for every query on the table", () => {
    const files = ["app", "lib"].flatMap((dir) =>
      (readdirSync(dir, { recursive: true }) as string[])
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => join(dir, f)),
    );
    const open: string[] = [];
    let seen = 0;
    for (const file of files) {
      const parts = readFileSync(file, "utf8").split(
        /\.from\(\s*["']opportunities["']\s*\)/,
      );
      for (const after of parts.slice(1)) {
        seen++;
        // Up to the next query, or the end of the statement.
        const query = after.split(/;\n|\.from\(/)[0];
        // Writing by id, or from a tender feed, shows nobody anything.
        const writes = /^\s*(\/\/.*\s*)?\.(insert|update|upsert|delete)\(/.test(
          query,
        );
        const checked = /added_by_org_id|visibleTo\(/.test(query);
        if (!writes && !checked) open.push(file);
      }
    }
    expect(seen).toBeGreaterThan(15);
    // getOpportunity checks the row after reading it (tested above). Sources
    // only counts one feed's rows, and own jobs aren't from a feed.
    expect(open).toEqual([
      "app/api/sources/route.ts",
      "lib/procurement/data.ts",
    ]);
  });
});
