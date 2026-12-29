/**
 * Faults the simulated roofer reviews found on 27 December 2026.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  existing: null as { id: string; title: string; created_at: string } | null,
  chunks: [] as Array<{ id: string }>,
  chunkError: null as { message: string } | null,
  log: [] as string[],
}));
const ingest = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({
  getServiceSupabase: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        limit: () =>
          table === "document_chunks"
            ? Promise.resolve({ data: db.chunks, error: db.chunkError })
            : query,
        single: async () => ({ data: db.existing, error: null }),
        delete: () => ({
          eq: async (_: string, id: string) => {
            db.log.push(`delete ${id}`);
            return { error: null };
          },
        }),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/documents", async (original) => ({
  ...(await original<typeof import("@/lib/documents")>()),
  ingestDocument: ingest,
}));
vi.mock("@/lib/embeddings", () => ({ generateEmbeddingsBatch: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => null }));
vi.mock("@/lib/openai", () => ({ openai: {}, CHAT_MODEL: "test" }));
vi.mock("@/lib/org", () => ({ getRequestOrgId: async () => "org-1" }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/documents/upload/route";
import { approvalsAsked } from "@/lib/procurement/approvals";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import { onlyPointsToQuestions } from "@/lib/rfp-extract";
import { safetySchemeNote } from "@/lib/safety-schemes";

describe("a manufacturer's approval in the notice", () => {
  const makers = (text: string, known?: string[]) =>
    approvalsAsked(text, known).map((a) => a.makers);

  it("is found however it is put", () => {
    for (const text of [
      "New flat roof. Bidders must be Bauder approved contractors. Site visit 5 May.",
      "Bidders must be Bauder approved.",
      "Tenderers must be a Bauder-approved flat roofing contractor",
      "The work must be done by a contractor approved by Bauder.",
      "Only installers approved to install Bauder systems will be considered.",
      "You must hold Bauder approval.",
      "Bauder accreditation is required.",
    ]) {
      expect(makers(text), text).toEqual([["Bauder"]]);
    }
  });

  it("knows either from both", () => {
    expect(
      makers("Bidders must be Bauder, IKO or Soprema approved contractors."),
    ).toEqual([["Bauder", "IKO", "Soprema"]]);
    expect(
      makers("Bidders must be Bauder and IKO approved contractors."),
    ).toEqual([["Bauder"], ["IKO"]]);
    expect(
      makers("Contractors must be Sika Sarnafil approved installers."),
    ).toEqual([["Sika Sarnafil"]]);
  });

  it("isn't seen where nobody has to have one", () => {
    for (const text of [
      "The roof must be Bauder or equal and approved.",
      "The contractor must install a Bauder system with a 20 year guarantee.",
      "The existing roof was laid by a Bauder approved contractor and must be kept.",
      "Bidders do not need to be Bauder approved contractors, but must have insurance.",
      "Bauder approved contractors preferred.",
      "This will replace the existing Approved Contractors List",
      "Bidders must be Council approved contractors.",
    ]) {
      expect(makers(text), text).toEqual([]);
    }
  });

  it("knows the makers the firm typed in", () => {
    const text = "Bidders must be Roofkrete approved contractors.";
    expect(makers(text)).toEqual([]);
    expect(makers(text, ["Roofkrete"])).toEqual([["Roofkrete"]]);
  });

  const job = (description: string) =>
    ({
      id: "o",
      title: "Flat roof replacement",
      description,
      cpv_codes: ["45261000"],
      regions: ["North West"],
      value_amount: 100_000,
      deadline_at: new Date(Date.now() + 40 * 864e5).toISOString(),
    }) as unknown as OpportunityRow;
  const firm = (approvals: object[]) =>
    ({
      name: "Ancoats",
      regions: [],
      sectors: [],
      services: ["Flat roofing"],
      keywords: ["roof"],
      excluded_keywords: [],
      excluded_buyers: [],
      preferred_buyers: [],
      cpv_codes: ["45261000"],
      certifications: [],
      accreditations: ["CHAS"],
      memberships: [],
      manufacturer_approvals: approvals,
    }) as unknown as OrganisationProfileRow;
  const RULE = "Bidders must be Bauder approved contractors.";

  it("is the first warning when the firm hasn't got it", () => {
    const without = scoreOpportunity(job(RULE), firm([]));
    expect(without.risks[0]).toBe(
      "They ask for Bauder approval. It isn't in My business.",
    );
    expect(without.recommendedAction).not.toBe("bid");
    const old = firm([{ manufacturer: "Bauder", expires_at: "2020-01-01" }]);
    expect(scoreOpportunity(job(RULE), old).risks[0]).toContain("run out");
  });

  it("counts in the firm's favour when it has", () => {
    const has = scoreOpportunity(
      job(RULE),
      firm([{ manufacturer: "Bauder", system: "felt roofs" }]),
    );
    expect(has.reasons).toContain(
      "You have what they ask for: Bauder approval",
    );
    expect(has.risks.join()).not.toContain("Bauder");
    expect(has.recommendedAction).toBe("bid");
  });

  it("says when it can come later", () => {
    const { risks } = scoreOpportunity(
      job(
        "Bidders must be Bauder approved contractors or be willing to become approved before the work starts.",
      ),
      firm([]),
    );
    expect(risks[0]).toContain("in place by the start of the work");
  });
});

describe("adding a file again", () => {
  const upload = () => {
    const body = new FormData();
    body.append("file", new File(["We hold CHAS."], "about.txt"));
    return POST(
      new NextRequest("http://x/api/documents/upload", {
        method: "POST",
        body,
      }),
    );
  };

  beforeEach(() => {
    db.existing = { id: "old", title: "about", created_at: "2026-12-27" };
    db.chunks = [];
    db.chunkError = null;
    db.log = [];
    ingest.mockReset().mockImplementation(async () => {
      db.log.push("save new");
      return { document_id: "new", chunk_count: 1, title: "about" };
    });
  });

  it("replaces one that was saved with nothing to read", async () => {
    expect((await upload()).status).toBe(200);
    expect(db.log).toEqual(["save new", "delete old"]);
  });

  it("keeps the old one if the new one can't be saved", async () => {
    ingest.mockRejectedValue(new Error("down"));
    expect((await upload()).status).toBeGreaterThanOrEqual(400);
    expect(db.log).toEqual([]);
  });

  it("still refuses a copy of one that works, or that can't be checked", async () => {
    db.chunks = [{ id: "c" }];
    expect((await upload()).status).toBe(409);
    db.chunks = [];
    db.chunkError = { message: "timeout" };
    expect((await upload()).status).toBe(409);
    expect(db.log).toEqual([]);
  });
});

describe("an instruction that only points to the questions", () => {
  it("isn't something to answer", () => {
    for (const text of [
      "Answer every question below.",
      "Bidders must answer all three quality questions below, using the headings given.",
      "Please complete all sections in full",
      "Respond to each of the following questions:",
    ]) {
      expect(onlyPointsToQuestions(text), text).toBe(true);
    }
  });

  it("stays a question when it asks for anything itself", () => {
    for (const text of [
      "Answer every question below and enclose your insurance certificate.",
      "Complete all sections of the pricing schedule",
      "Describe how you will answer all resident questions",
      "Answer question 3 below.",
    ]) {
      expect(onlyPointsToQuestions(text), text).toBe(false);
    }
  });
});

describe("a safety certificate question", () => {
  const ASKS = "Do you hold a current SSIP health and safety certificate?";

  it("tells the AI that Safe-T-Cert counts", () => {
    const note = safetySchemeNote(ASKS, [
      "We have held Safe-T-Cert since 2015",
    ]);
    expect(note).toContain("Safe-T-Cert");
    expect(
      safetySchemeNote("Provide your safety accreditation, such as CHAS", [
        "Accreditations: Safe-T-Cert.",
      ]),
    ).toBe(note);
  });

  it("says nothing for a firm with none, or for another question", () => {
    expect(safetySchemeNote(ASKS, ["We are roofers."])).toBeNull();
    expect(
      safetySchemeNote("How will you keep pupils safe on site?", [
        "Accreditations: CHAS.",
      ]),
    ).toBeNull();
  });
});
