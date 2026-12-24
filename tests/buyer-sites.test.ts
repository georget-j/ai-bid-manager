import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  BUYER_SITES,
  buyerRoute,
  isSitePage,
  linksIn,
  type BuyerRoute,
} from "@/lib/buyer-sites";
import {
  collectTenderDocuments,
  namedFiles,
} from "@/lib/procurement/documents";
import type { NormalizedDocument } from "@/lib/procurement/types";
import { unpackTenderFiles } from "@/lib/upload-tender-file";

const site = (submission_url: string, more = {}) =>
  buyerRoute({ submission_url, ...more }) as Extract<
    BuyerRoute,
    { kind: "site" }
  >;
const doc = (url: string | null, title = "biddingDocuments") =>
  ({ id: title, title, url }) as unknown as NormalizedDocument;

// Links and wording as they appear on real notices.
describe("finding the buyer's site", () => {
  it.each([
    ["https://www.kentbusinessportal.org.uk/respond/46N7X3AV38", "delta"],
    ["https://newlon.delta-esourcing.com/respond/8K2X727X66", "delta"],
    ["https://in-tendhost.co.uk/believehousing/aspx/Home", "in-tend"],
    ["www.the-chest.org.uk", "procontract"],
    ["https://etenderwales.bravosolution.co.uk/home.html", "etenderwales"],
    ["https://homeoffice.app.jaggaer.com/go/8989987401A240C98E87", "jaggaer"],
    ["https://yortender.eu-supply.com/login.asp?B=YORTENDER", "eu-supply"],
    [
      "https://www.publictendersscotland.publiccontractsscotland.gov.uk/",
      "pcs-tender",
    ],
    ["http://www.publiccontractsscotland.gov.uk", "pcs"],
  ])("%s is %s", (link, id) => {
    expect(site(link).siteId).toBe(id);
  });

  it("finds the link inside the buyer's instructions, and keeps them", () => {
    const text =
      "Tenders must be submitted through In-tend: address is https://in-tendhost.co.uk/eastsuffolk/aspx/Home.";
    const route = site(text);
    expect(route.link).toBe("https://in-tendhost.co.uk/eastsuffolk/aspx/Home");
    expect(route.note).toBe(text);
    expect(site("https://in-tendhost.co.uk/abp/aspx/Home").note).toBeNull();
  });

  it("prefers the job's own page to the site's front page", () => {
    const advert = "https://procontract.due-north.com/Advert?advertId=4bc9";
    expect(
      site("https://procontract.due-north.com/", { documents: [doc(advert)] })
        .link,
    ).toBe(advert);
  });

  it("gives Delta's access code, and Kent's own sign-up page", () => {
    const route = site(
      "https://www.kentbusinessportal.org.uk/respond/46N7X3AV38",
    );
    expect(route.accessCode).toBe("46N7X3AV38");
    expect(route.signUp).toContain("kentbusinessportal.org.uk");
    expect(
      site("https://www.delta-esourcing.com/delta/respondToList.html")
        .accessCode,
    ).toBeNull();
  });

  it("remembers one account for a shared site, and one for each buyer otherwise", () => {
    const key = (link: string) => site(link).accountKey;
    expect(key("https://newlon.delta-esourcing.com/respond/8K2X727X66")).toBe(
      key("https://www.delta-esourcing.com/respond/5T92XEWM6H"),
    );
    expect(key("https://in-tendhost.co.uk/abp/aspx/Home")).toBe(
      "https://in-tendhost.co.uk/abp",
    );
    expect(key("https://in-tendhost.co.uk/eastsuffolk/aspx/Home")).not.toBe(
      key("https://in-tendhost.co.uk/abp/aspx/Home"),
    );
  });

  it("knows bids by email, other sites, and when the notice doesn't say", () => {
    expect(
      buyerRoute({
        submission_url: "All tenders to tenders@broads-authority.gov.uk.",
        description: "We also use https://www.delta-esourcing.com",
      }),
    ).toMatchObject({
      kind: "email",
      email: "tenders@broads-authority.gov.uk",
    });
    expect(
      buyerRoute({ submission_url: "https://www.example.org/tenders/1" }),
    ).toMatchObject({ kind: "other", host: "example.org" });
    expect(
      buyerRoute({
        submission_url: null,
        documents: [doc("https://www.find-tender.service.gov.uk/Notice/1")],
      }),
    ).toBeNull();
  });

  it("only links to secure pages, and gives every site steps", () => {
    for (const s of BUYER_SITES) {
      expect(s.steps.length).toBeGreaterThan(1);
      expect(s.getFiles.length).toBeGreaterThan(1);
      for (const url of [s.home, s.signUp, s.source]) {
        if (url) expect(url).toMatch(/^https:\/\//);
      }
    }
    expect(linksIn("no link here")).toEqual([]);
  });
});

describe("telling files from sign-in pages", () => {
  const login = "https://supplierlive.proactisp2p.com/Account/Login";
  const file =
    "https://www.sell2wales.gov.wales/Assets/NoticeBuilder_FileDownload.aspx?id=390699";

  it("reads files and leaves sign-in pages alone", () => {
    expect(isSitePage(login)).toBe(true);
    expect(isSitePage("https://etenders.nhmfframeworx.org.uk/")).toBe(true);
    expect(isSitePage("www.supplyingthesouthwest.org.uk")).toBe(true);
    expect(isSitePage(file)).toBe(false);
    expect(
      collectTenderDocuments({ documents: [doc(login), doc(file)] }),
    ).toHaveLength(1);
  });

  it("lists the files a notice names without a link", () => {
    expect(
      namedFiles([doc(null, "Bill of Quantities"), doc(file, "Drawings")]),
    ).toEqual(["Bill of Quantities"]);
  });
});

describe("opening a tender pack", () => {
  async function zip(entries: Record<string, string | Uint8Array>) {
    const z = new JSZip();
    for (const [name, body] of Object.entries(entries)) z.file(name, body);
    return z.generateAsync({ type: "uint8array" });
  }
  const asFile = (body: Uint8Array | string, name: string) =>
    new File([body as BlobPart], name);

  it("takes out what we can read and says what it left", async () => {
    const pack = await zip({
      "Pack/ITT.pdf": "a",
      "Pack/Lot 1/Appendix A.docx": "b",
      "Pack/Lot 2/Appendix A.docx": "c",
      "Pack/Roof plan.dwg": "d",
      "Pack/Old form.doc": "e",
      "__MACOSX/Pack/._ITT.pdf": "f",
      "Pack/Prices.zip": await zip({ "Pricing.xls": "g" }),
    });
    const { files, problems } = await unpackTenderFiles([
      asFile(pack, "Pack.zip"),
    ]);
    expect(files.map((f) => f.name).sort()).toEqual([
      "Appendix A.docx",
      "ITT.pdf",
      "Lot 2 - Appendix A.docx",
      "Pricing.xls",
    ]);
    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).toMatch(/Roof plan\.dwg.*\.docx/);
  });

  it("says so when a ZIP won't open or a file is too big", async () => {
    const { files, problems } = await unpackTenderFiles([
      asFile("not a zip", "Locked.zip"),
      asFile(new Uint8Array(11 * 1024 * 1024), "Drawings.pdf"),
      asFile("a", "ITT.pdf"),
    ]);
    expect(files.map((f) => f.name)).toEqual(["ITT.pdf"]);
    expect(problems[0]).toContain("password");
    expect(problems[1]).toContain("over 10 MB");
  });
});
