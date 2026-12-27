/**
 * Proof on a bid: past jobs with photos, manufacturer approvals, and finished
 * answers used again. Photos stay in the firm's own folder, and nothing about one
 * job is passed off as another.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { brandTheme } from "@/lib/brand";
import { generateResponseDocx } from "@/lib/export-response-docx";
import { deleteDroppedPhotos, jpegSize, photosFor } from "@/lib/job-photos";
import { checkMustHaves, type MustHave } from "@/lib/must-haves";
import { matchPastAnswers, type PastAnswer } from "@/lib/past-answers";
import { profileFacts } from "@/lib/profile-facts";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { withJobIds } from "@/lib/supplier-pack/data";
import { packFacts } from "@/lib/supplier-pack/facts";
import { EMPTY_PACK, type PastJob } from "@/lib/supplier-pack/types";

const mocks = vi.hoisted(() => ({
  download: vi.fn(),
  remove: vi.fn(),
  embed: vi.fn(),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    storage: {
      from: () => ({ download: mocks.download, remove: mocks.remove }),
    },
  }),
}));
vi.mock("@/lib/embeddings", () => ({ generateEmbeddingsBatch: mocks.embed }));

/** The start of a JPEG: an app block, then a frame header of the given size. */
function jpeg(width: number, height: number, bytes = 40): Uint8Array {
  const out = new Uint8Array(bytes);
  out.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8]);
  new DataView(out.buffer).setUint16(13, height);
  new DataView(out.buffer).setUint16(15, width);
  return out;
}

const photo = (
  id: string,
  stage: "Before" | "During" | "After" = "Before",
) => ({
  id,
  stage,
  width: 1000,
  height: 750,
});
const CHURCH: PastJob = {
  id: "church",
  work: "Re-slated the nave",
  client: "St Mary's PCC",
  listing: "Grade I listed",
  roof: "Welsh slate and code 7 lead",
  architect: "Marsh & Co",
  problem: "We found bats in week one.\nWe paused that bay.",
  quote: "A joy to work with",
  quote_by: "The churchwarden",
  contact_name: "Janet Ellis",
  photos: [photo("a"), photo("b", "After")],
};
const FLATS: PastJob = {
  id: "flats",
  work: "Re-roofed 12 flats",
  client: "Homes",
};
const PACK = { ...EMPTY_PACK, past_jobs: [CHURCH, FLATS] };

beforeEach(() => {
  mocks.remove.mockReset().mockResolvedValue({ error: null });
  mocks.download.mockReset().mockResolvedValue({
    data: new Blob([jpeg(1000, 750) as BlobPart]),
    error: null,
  });
});

describe("photos", () => {
  it("reads a JPEG's size and refuses anything else", () => {
    expect(jpegSize(jpeg(1000, 750))).toEqual({ width: 1000, height: 750 });
    expect(jpegSize(new Uint8Array(40))).toBeNull();
    expect(jpegSize(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });

  it("only looks in the firm's own folder", async () => {
    await photosFor("org-1", [CHURCH]);
    expect(mocks.download.mock.calls.flat()).toEqual([
      "org-1/a.jpg",
      "org-1/b.jpg",
    ]);
  });

  it("gives every job one photo before any job gets a second", async () => {
    mocks.download.mockResolvedValue({
      data: new Blob([new Uint8Array(1_000_000)]),
      error: null,
    });
    const jobs = ["1", "2", "3"].map((n) => ({
      ...FLATS,
      id: n,
      photos: [photo(`${n}a`), photo(`${n}b`)],
    }));
    expect([...(await photosFor("org", jobs)).keys()]).toEqual([
      "1a",
      "2a",
      "3a",
    ]);
  });

  it("deletes only the photos that are no longer on any job", async () => {
    const without = { ...CHURCH, photos: [photo("b")] };
    await deleteDroppedPhotos("org-1", [CHURCH], [FLATS, without]);
    expect(mocks.remove).toHaveBeenCalledWith(["org-1/a.jpg"]);
    mocks.remove.mockClear();
    await deleteDroppedPhotos("org-1", [CHURCH], [CHURCH, FLATS]);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe("past jobs", () => {
  it("gives older jobs an id that stays the same", () => {
    const old = [
      { work: "Roof", client: "A" },
      { work: "Roof", client: "A" },
    ];
    const ids = withJobIds(old).map((job) => job.id);
    expect(new Set(ids).size).toBe(2);
    expect(withJobIds(old).map((job) => job.id)).toEqual(ids);
    expect(withJobIds([CHURCH])[0].id).toBe("church");
  });

  it("tells the draft about the picked jobs only, without the contact", () => {
    const jobs = (shown?: string[]) =>
      packFacts(PACK, "the Health and Safety Executive", shown).filter((f) =>
        f.startsWith("Past job"),
      );
    expect(jobs()).toHaveLength(2);
    expect(jobs(["gone"])).toHaveLength(2);
    const [church, ...others] = jobs(["church"]);
    expect(others).toEqual([]);
    expect(church).toContain("Grade I listed");
    expect(church).toContain("Marsh & Co");
    expect(church).toContain('"A joy to work with", The churchwarden.');
    expect(church).not.toContain("\n");
    expect(church).not.toContain("Janet Ellis");
  });

  it("puts picked jobs and photos in the file for the buyer", async () => {
    const make = async (jobs: PastJob[]) => {
      const file = await generateResponseDocx(
        { title: "Re-roof", buyer_name: "A Council" },
        "Hartwell Roofing",
        [],
        null,
        true,
        [],
        brandTheme(null),
        { jobs, photos: await photosFor("org", jobs) },
      );
      const zip = await JSZip.loadAsync(file);
      const xml = await zip.file("word/document.xml")!.async("string");
      return {
        text: xml.replace(/<[^>]+>/g, " ").replace(/&apos;/g, "'"),
        photos: Object.keys(zip.files).filter((f) => f.endsWith(".jpg")).length,
      };
    };
    const shown = await make([CHURCH]);
    expect(shown.text).toContain("Our past projects");
    expect(shown.text).toContain("We paused that bay.");
    expect(shown.text).toContain("Janet Ellis");
    expect(shown.text).not.toMatch(/undefined|null|NaN/);
    // The test's two photos are the same picture, so the file may hold it once.
    expect(shown.photos).toBeGreaterThan(0);
    expect((await make([])).text).not.toContain("Our past projects");
  });
});

describe("manufacturer approvals", () => {
  const firm = (expires_at?: string) =>
    ({
      name: "Hartwell",
      manufacturer_approvals: [
        { manufacturer: "Sika Sarnafil", system: "single ply", expires_at },
      ],
    }) as unknown as OrganisationProfileRow;
  const check = (name: string, profile = firm()) => {
    const must: MustHave = {
      kind: "accreditation",
      amount: null,
      names: [name],
      or_equivalent: false,
      can_get_later: false,
      label: name,
    };
    return checkMustHaves([{ id: "q", must_haves: [must] }], profile, {
      today: "2026-12-24",
      deadline: null,
    })![0];
  };

  it("meets a must-have only for that manufacturer", () => {
    expect(check("Sarnafil approved installer").status).toBe("meets");
    expect(check("Sika Sarnafil certified contractor").status).toBe("meets");
    expect(check("Bauder approved installer").status).toBe("check");
    // Nobody is named, so only the firm knows which it needs.
    expect(check("Approved installer").status).toBe("check");
    expect(check("Single ply approved installer").status).toBe("check");
  });

  it("doesn't count one that has run out", () => {
    const old = check("Sarnafil approved installer", firm("2026-06-30"));
    expect(old.status).toBe("check");
    expect(old.detail).toContain("run out");
    const facts = profileFacts(firm("2026-06-30"), new Date("2026-12-24"));
    expect(facts.join()).toContain("ran out on 30 June 2026");
  });
});

describe("finished answers", () => {
  const past = (id: string, question: string, answer = id): PastAnswer => ({
    id,
    question,
    answer,
    bid: "School roof",
    finished_at: "2026-11-01T00:00:00Z",
  });
  const NEW = "How will you keep people safe when working at height?";
  const SAFETY = "Describe your health and safety arrangements.";
  /** Each text's closeness to NEW, as a two-number vector. */
  const closeness = (scores: Record<string, number>) =>
    mocks.embed.mockImplementation(async (texts: string[]) =>
      texts.map((t) => {
        const s = t === NEW ? 1 : scores[t];
        return [s, Math.sqrt(1 - s * s)];
      }),
    );

  it("offers a loose match only on the same topic", async () => {
    closeness({ [SAFETY]: 0.45, "Tell us about waste.": 0.45, Other: 0.1 });
    const find = await matchPastAnswers(
      [NEW],
      [
        past("s", SAFETY),
        past("w", "Tell us about waste."),
        past("o", "Other"),
      ],
    );
    expect(find(NEW).map((p) => p.id)).toEqual(["s"]);
  });

  it("offers the same answer once, and nothing when comparing fails", async () => {
    closeness({ [SAFETY]: 0.9 });
    const twice = [past("1", SAFETY, "same"), past("2", SAFETY, "same")];
    expect((await matchPastAnswers([NEW], twice))(NEW)).toHaveLength(1);
    mocks.embed.mockRejectedValue(new Error("down"));
    expect((await matchPastAnswers([NEW], twice))(NEW)).toEqual([]);
  });

  it("doesn't call the AI for a firm with no finished answers", async () => {
    mocks.embed.mockReset();
    expect((await matchPastAnswers([NEW], []))(NEW)).toEqual([]);
    expect(mocks.embed).not.toHaveBeenCalled();
  });
});
