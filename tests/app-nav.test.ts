import { describe, it, expect } from "vitest";
import {
  NAV_EXTRA,
  NAV_EXTRA_GROUPS,
  NAV_MAIN,
  NAV_OPERATOR,
  NAV_PLAN,
  isExtraPath,
  isItemActive,
  isNavActive,
} from "@/components/nav-items";
import { CRUMB_MAP, crumbLabelFor } from "@/components/AppTopbar";

const EXTRA_ITEMS = NAV_EXTRA_GROUPS.flatMap((g) => g.items);
const ALL_ITEMS = [
  ...NAV_MAIN,
  NAV_PLAN,
  NAV_EXTRA,
  ...EXTRA_ITEMS,
  ...NAV_OPERATOR,
];

describe("sidebar navigation structure", () => {
  it("the main menu is only the roofing journey", () => {
    expect(NAV_MAIN.map((i) => [i.label, i.href])).toEqual([
      ["Home", "/"],
      ["Find work", "/opportunities"],
      ["My bids", "/pipeline"],
      ["My business", "/profile"],
      ["Supplier lists", "/supplier-lists"],
    ]);
  });

  it("nothing from the earlier site is lost: it is all under Everything else", () => {
    expect(EXTRA_ITEMS.map((i) => i.href)).toEqual([
      "/all-tenders",
      "/buyers",
      "/alerts",
      "/grants",
      "/my-grants",
      "/my-applications",
      "/funders",
      "/investor-events",
      "/programmes",
      "/ask",
      "/review",
      "/compliance",
      "/history",
      "/clients",
      "/team",
    ]);
    for (const item of EXTRA_ITEMS) expect(item.about, item.href).toBeTruthy();
  });

  it("knows which pages belong to Everything else", () => {
    for (const path of ["/everything-else", "/grants/123", "/all-tenders"])
      expect(isExtraPath(path), path).toBe(true);
    for (const path of ["/", "/opportunities/123", "/profile", "/admin"])
      expect(isExtraPath(path), path).toBe(false);
  });

  it("keeps the Team owner/admin gate and operator gates on Sources + Admin", () => {
    const team = EXTRA_ITEMS.find((i) => i.href === "/team");
    expect(team?.ownerAdmin).toBe(true);
    expect(NAV_OPERATOR.map((i) => i.href)).toEqual([
      "/sources",
      "/admin",
      "/posted-jobs",
    ]);
    expect(NAV_OPERATOR.every((i) => i.operatorOnly)).toBe(true);
  });

  it("every route appears at most once", () => {
    const hrefs = ALL_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("no internal jargon in any user-facing label", () => {
    const labels = [
      ...ALL_ITEMS.map((i) => i.label),
      ...NAV_EXTRA_GROUPS.map((g) => g.label),
    ];
    for (const label of labels) {
      expect(label).not.toMatch(/\b(rfp|chunks?|extraction|intelligence)\b/i);
    }
  });
});

describe("isItemActive", () => {
  it("highlights the menu item that a page is reached from", () => {
    const activeOn = (path: string) =>
      NAV_MAIN.filter((i) => isItemActive(path, i)).map((i) => i.label);
    expect(activeOn("/")).toEqual(["Home"]);
    expect(activeOn("/opportunities/1/rfp")).toEqual(["Find work"]);
    expect(activeOn("/my-opportunities")).toEqual(["Find work"]);
    expect(activeOn("/local-buyers")).toEqual(["Find work"]);
    expect(activeOn("/more-portals")).toEqual(["Find work"]);
    expect(activeOn("/responses")).toEqual(["My bids"]);
    expect(activeOn("/documents")).toEqual(["My business"]);
  });
});

describe("isNavActive", () => {
  it("Home is active only on the exact root path", () => {
    expect(isNavActive("/", "/", true)).toBe(true);
    expect(isNavActive("/grants", "/", true)).toBe(false);
  });

  it("nested routes highlight their parent item", () => {
    expect(isNavActive("/grants/abc-123", "/grants")).toBe(true);
    expect(isNavActive("/opportunities/55/gaps", "/opportunities")).toBe(true);
    expect(
      isNavActive("/investor-events/organizers/x", "/investor-events"),
    ).toBe(true);
  });

  it("does not highlight lookalike prefixes", () => {
    expect(isNavActive("/grant-sources", "/grants")).toBe(false);
    expect(isNavActive("/my-grants", "/grants")).toBe(false);
  });
});

describe("crumbLabelFor", () => {
  it("labels the core pages in plain English", () => {
    expect(crumbLabelFor("/")).toBe("Home");
    expect(crumbLabelFor("/opportunities")).toBe("Find work");
    expect(crumbLabelFor("/grants")).toBe("Find grants");
    expect(crumbLabelFor("/my-grants")).toBe("Grants matched to you");
    expect(crumbLabelFor("/my-applications")).toBe("My applications");
    expect(crumbLabelFor("/funders")).toBe("Funders");
    expect(crumbLabelFor("/programmes")).toBe("Programmes");
    expect(crumbLabelFor("/investor-events")).toBe("Investor events");
    expect(crumbLabelFor("/documents")).toBe("My documents");
  });

  it("nested routes inherit the most specific label", () => {
    expect(crumbLabelFor("/grants/some-grant-id")).toBe("Find grants");
    expect(crumbLabelFor("/funders/Innovate%20UK")).toBe("Funders");
    expect(crumbLabelFor("/buyers/some-buyer")).toBe("Buyers");
    expect(crumbLabelFor("/review/42")).toBe("Review queue");
    expect(crumbLabelFor("/investor-events/organizers/some-org")).toBe(
      "Event organiser",
    );
  });

  it("dynamic-segment keys match real URLs", () => {
    expect(crumbLabelFor("/opportunities/abc123/gaps")).toBe("Evidence gaps");
    expect(crumbLabelFor("/clients/9f3/evidence")).toBe("Evidence vault");
    // sibling detail pages fall back to the section label
    expect(crumbLabelFor("/opportunities/abc123")).toBe("Find work");
    expect(crumbLabelFor("/clients/9f3")).toBe("Clients");
  });

  it("legacy answer-builder draft path gets a plain-English label", () => {
    expect(crumbLabelFor("/rfp/drafts/some-draft")).toBe("Application");
  });

  it("deleted routes no longer carry crumb labels", () => {
    // /demo, /rfp and /rfp/history were removed (E2E review v1); only the
    // guided drafts flow under /rfp/drafts survives.
    expect(CRUMB_MAP).not.toHaveProperty("/demo");
    expect(CRUMB_MAP).not.toHaveProperty("/rfp");
    expect(CRUMB_MAP).not.toHaveProperty("/rfp/history");
  });

  it("never renders 'Page' for any app route", () => {
    const routes = [
      "/",
      "/admin",
      "/alerts",
      "/all-tenders",
      "/ask",
      "/billing",
      "/buyers",
      "/buyers/crown-commercial",
      "/clients",
      "/clients/1",
      "/clients/1/evidence",
      "/compliance",
      "/compliance/1",
      "/documents",
      "/everything-else",
      "/funders",
      "/funders/innovate-uk",
      "/grant-sources",
      "/grants",
      "/grants/1",
      "/history",
      "/investor-events",
      "/investor-events/organizers/some-slug",
      "/my-applications",
      "/my-grants",
      "/my-opportunities",
      "/opportunities",
      "/opportunities/1",
      "/opportunities/1/buyer",
      "/opportunities/1/gaps",
      "/opportunities/1/rfp",
      "/pipeline",
      "/profile",
      "/programmes",
      "/responses",
      "/review",
      "/review/1",
      "/rfp/drafts/1",
      "/sources",
      "/team",
    ];
    for (const route of routes) {
      const label = crumbLabelFor(route);
      expect(label).not.toBe("Page");
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it("falls back to a humanised segment for unmapped routes", () => {
    expect(crumbLabelFor("/auth/update-password")).toBe("Update password");
  });

  it("no internal jargon in any crumb label", () => {
    for (const label of Object.values(CRUMB_MAP)) {
      expect(label).not.toMatch(/\b(rfp|chunks?|extraction)\b/i);
    }
  });
});
