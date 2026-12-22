/**
 * ProContract connector and duplicate rules. No live network: the fixtures are
 * trimmed copies of public pages fetched on 2026-12-22, with contact details
 * removed and one long description shortened.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const get = vi.hoisted(() => vi.fn<(url: string) => Promise<string>>());
vi.mock("@/lib/procurement/connectors/proactis", () => ({ proactisGet: get }));
vi.stubEnv("PROCONTRACT_PAUSE_MS", "0");

const {
  hasPageAfter,
  londonInstant,
  parseDetail,
  parseListing,
  proContractConnector,
} = await import("@/lib/procurement/connectors/procontract");
const { coreTitle, isSameTender } =
  await import("@/lib/procurement/duplicates");

const fixture = (name: string) =>
  readFileSync(join(__dirname, "fixtures", name), "utf-8");
const LIST = fixture("procontract-list.html");
const ADVERT = fixture("procontract-advert.html");
const TODAY = new Date().toISOString().slice(0, 10);

describe("reading pages", () => {
  it("reads every row of the list", () => {
    const rows = parseListing(LIST);
    expect(rows).toHaveLength(10);
    expect(rows[1]).toEqual({
      id: "04dbf711-11fe-f111-8147-6045bdf14b1f",
      reference: "DN839806",
      title: "Specialist Concrete Repairs and Associated Works Framework",
      buyer: "Merseytravel",
      opens: "2026-12-22",
      closes: "2027-01-22",
      value: 10_000_000,
    });
    expect(rows[0].value).toBeNull();
    expect(rows[3].title).toContain("Food & Household");
  });

  it("knows when there is another page", () => {
    expect(hasPageAfter(LIST, 1)).toBe(true);
    expect(hasPageAfter(LIST, 59)).toBe(true);
    expect(hasPageAfter(LIST, 60)).toBe(false);
  });

  it("reads a notice's own page", () => {
    const d = parseDetail(ADVERT);
    expect(d.cpvCodes).toContain("45340000");
    expect(d.cpvCodes).toHaveLength(22);
    expect(d.regions).toHaveLength(12);
    expect(d.regions[0]).toBe("North West (England)");
    expect(d.description).toMatch(/competition\.\nESPO are/);
    expect(d.closesAt).toBe("2026-12-23T17:00:00.000Z");
    expect(d.contractStart).toBe("2027-07-21");
    expect(d.contractEnd).toBe("2029-07-20");
  });

  it("ignores category codes that aren't CPV", () => {
    const html = `<div class="row"><div>Categories</div><div><div>271330 - Software</div></div></div>`;
    expect(parseDetail(html).cpvCodes).toEqual([]);
  });

  it("allows for summer time", () => {
    expect(londonInstant("2026-07-01", "12:00")).toBe(
      "2026-07-01T11:00:00.000Z",
    );
    expect(londonInstant("2026-07-01", "00:00")).toBe(
      "2026-06-30T23:00:00.000Z",
    );
  });
});

describe("fetching", () => {
  const window = {
    from: new Date("2026-12-22T00:00:00Z"),
    to: new Date("2026-12-31T00:00:00Z"),
  };
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation(async (url) =>
      url.includes("/Opportunities/") ? LIST : ADVERT,
    );
  });

  it("opens only notices in the window and stops at an older one", async () => {
    const res = await proContractConnector.fetchSince(window);
    expect(res.rawItems).toHaveLength(8); // two of the ten opened on the 21st
    expect(get).toHaveBeenCalledTimes(9);
    expect(res.hasMore).toBe(false);
  });

  it("keeps its original window when it resumes, then checks for newer", async () => {
    const wide = { ...window, from: new Date("2026-12-01T00:00:00Z") };
    const first = await proContractConnector.fetchSince(wide);
    expect(first.nextCursor).toBe(`2|2026-12-01|${TODAY}`);

    // Resumed the next day at the last page, with a later `from`.
    const last = await proContractConnector.fetchSince({
      ...window,
      cursor: "60|2026-12-01|2026-12-20",
    });
    expect(last.rawItems).toHaveLength(10);
    expect(last.nextCursor).toBe(`1|2026-12-19|${TODAY}`);
  });

  it("keeps the list's details when a notice page fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    get.mockImplementation(async (url) => {
      if (url.includes("/Opportunities/")) return LIST;
      throw new Error("HTTP 500");
    });
    const res = await proContractConnector.fetchSince(window);
    const [opp] = await proContractConnector.normalize(res.rawItems[0]);
    expect(opp).toMatchObject({
      title: "Hostile Vehicle Mitigation barrier systems",
      deadlineAt: "2027-01-12T23:59:00.000Z",
      cpvCodes: [],
    });
  });

  it("reports a changed page instead of an empty list", async () => {
    get.mockResolvedValue("<html></html>");
    await expect(proContractConnector.fetchSince(window)).rejects.toThrow(
      /has it changed/,
    );
  });

  it("marks market engagement as planning and stores no contact", async () => {
    const res = await proContractConnector.fetchSince(window);
    const [opp] = await proContractConnector.normalize(res.rawItems[0]);
    expect(opp.procurementStage).toBe("planning");
    expect(opp.sourceUrl).toBe(
      "https://procontract.due-north.com/Advert?advertId=e933e156-f2fd-f111-8147-6045bdf14b1f",
    );
    expect(JSON.stringify(opp)).not.toContain("@");
  });
});

describe("tenders listed elsewhere", () => {
  const opp = (o: { title: string; buyerName: string }) => ({
    sourceName: "procontract" as const,
    sourceNoticeId: "1",
    procurementStage: "tender" as const,
    status: "active" as const,
    cpvCodes: [],
    deadlineAt: "2027-01-22T12:00:00.000Z",
    rawJson: null,
    ...o,
  });
  const other = {
    title: "GM Trusted Adults and Mentoring Alliance",
    buyer_name: "GREATER MANCHESTER COMBINED AUTHORITY",
    deadline_at: "2027-01-22T17:00:00+00:00",
    procurement_stage: "tender",
  };
  const mine = opp({
    title: "GMCA 2226 GM Trusted Adults and Mentoring Alliance",
    buyerName: "Greater Manchester Combined Authority",
  });

  it("removes references and repeated titles", () => {
    expect(coreTitle("6376 - Highways Maintenance")).toBe(
      "highways maintenance",
    );
    expect(coreTitle("AC2647 Homecare (AC2647 Homecare)")).toBe("homecare");
    expect(coreTitle("Roof renewal (Phase 2)")).toBe("roof renewal phase 2");
    expect(coreTitle("2026")).toBe("2026");
  });

  it("recognises the same tender", () => {
    expect(isSameTender(mine, other)).toBe(true);
  });

  it("keeps tenders that differ in buyer, deadline, stage or name", () => {
    for (const change of [
      { buyer_name: "Leeds City Council" },
      { deadline_at: "2027-03-01T12:00:00+00:00" },
      { deadline_at: null },
      { procurement_stage: "planning" },
      { title: "Roof renewal" },
    ]) {
      expect(isSameTender(mine, { ...other, ...change })).toBe(false);
    }
    // "Council" and "Borough" alone don't make two buyers the same.
    expect(
      isSameTender(
        opp({ title: "Roofing works", buyerName: "Luton Borough Council" }),
        {
          ...other,
          title: "Roofing works",
          buyer_name: "Wirral Borough Council",
        },
      ),
    ).toBe(false);
  });
});
