/** Faults found by testing a firm's own details and paperwork end to end. */

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { GET as getProfile } from "@/app/api/profile/route";
import { PATCH } from "@/app/api/supplier-pack/route";
import { emptyForm, formProblem } from "@/app/profile/form-state";
import { brandTheme } from "@/lib/brand";
import { EMPTY_PLAN, planGaps } from "@/lib/safety-plan";
import { generateSafetyPlanDocx } from "@/lib/safety-plan-docx";
import { MAX_JOBS, type PastJob } from "@/lib/supplier-pack/types";

const db = vi.hoisted(() => ({
  jobs: [] as unknown[],
  profile: { data: null, error: null } as { data: unknown; error: unknown },
  dropped: vi.fn(),
}));
vi.mock("@/lib/org", () => ({ getRequestOrgId: async () => "org" }));
vi.mock("@/lib/supplier-pack/data", () => ({
  getSupplierPack: async () => ({ past_jobs: db.jobs }),
  saveSupplierPack: async (_: string, fields: { past_jobs?: unknown[] }) => {
    if (fields.past_jobs) db.jobs = fields.past_jobs;
  },
}));
vi.mock("@/lib/job-photos", () => ({ deleteDroppedPhotos: db.dropped }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => db.profile }) }),
    }),
  }),
}));

const job = (id: string, work = id): PastJob => ({ id, work, client: "C" });
const patch = (body: object) =>
  PATCH(
    new NextRequest("http://x/api/supplier-pack", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  db.jobs = [job("a"), job("b")];
  db.dropped.mockReset();
});

describe("saving past jobs", () => {
  it("adds a job once, however often it is sent", async () => {
    await patch({ past_job: job("c") });
    const res = await patch({ past_job: job("c", "changed") });
    expect((await res.json()).past_jobs).toEqual(db.jobs);
    expect(db.jobs).toEqual([job("a"), job("b"), job("c", "changed")]);
  });

  it("leaves jobs added elsewhere alone", async () => {
    // The page was opened before "b" was added, and only knows about "a".
    await patch({ remove_past_job: "a" });
    expect(db.jobs).toEqual([job("b")]);
    expect(db.dropped).toHaveBeenCalledWith(
      "org",
      [job("a"), job("b")],
      [job("b")],
    );
  });

  it("stops at the most we keep, but still lets one be changed", async () => {
    db.jobs = Array.from({ length: MAX_JOBS }, (_, i) => job(`j${i}`));
    expect((await patch({ past_job: job("new") })).status).toBe(400);
    expect((await patch({ past_job: job("j3", "changed") })).status).toBe(200);
    expect(db.jobs).toHaveLength(MAX_JOBS);
  });
});

describe("loading a firm's details", () => {
  it("tells a new firm from details that couldn't be read", async () => {
    db.profile = { data: null, error: { code: "PGRST116", message: "" } };
    expect(await (await getProfile()).json()).toMatchObject({ profile: null });

    db.profile = { data: null, error: { code: "57014", message: "timeout" } };
    expect((await getProfile()).status).toBe(500);
  });
});

describe("the safety plan", () => {
  it("keeps the whole of a size at the start of a line", async () => {
    const file = await generateSafetyPlanDocx({
      job: {
        title: "Job",
        customer: null,
        place: null,
        contact: null,
        kind: "client",
        safetyBody: "the Health and Safety Executive",
      },
      plan: {
        ...EMPTY_PLAN,
        work: ["repair"],
        start_date: "2027-01-20",
        other_dangers: "10.5m drop at the rear",
        other_steps: "2.4m guard rail\n1. Lift the slates\n2.Clear up",
      },
      firm: "Firm",
      theme: brandTheme(null),
    });
    const zip = await JSZip.loadAsync(file);
    const xml = await zip.file("word/document.xml")!.async("string");
    const lines = [...xml.matchAll(/<w:t[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(lines).toEqual(
      expect.arrayContaining([
        "10.5m drop at the rear",
        "2.4m guard rail",
        "Lift the slates",
        "Clear up",
      ]),
    );
  });

  it("won't finish before it starts", () => {
    const dates = (start_date: string, finish_date: string) =>
      planGaps({ ...EMPTY_PLAN, start_date, finish_date }).join(" ");
    expect(dates("2027-01-20", "2027-01-05")).toContain("before the start");
    expect(dates("2027-01-20", "2027-01-20")).not.toContain("before the start");
    expect(dates("2027-01-20", "")).not.toContain("before the start");
  });
});

it("spots a smallest job above the biggest", () => {
  const range = (min_contract_value: string, max_contract_value: string) =>
    formProblem({ ...emptyForm(), min_contract_value, max_contract_value });
  expect(range("50000", "1000")).toContain("smallest job");
  expect(range("1000", "50000")).toBeNull();
  expect(range("50000", "")).toBeNull();
});
