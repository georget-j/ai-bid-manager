import type { ReactNode } from "react";
import Link from "next/link";
import { listPortals, type Portal } from "@/lib/portals";

export const dynamic = "force-dynamic";

export const metadata = { title: "More portals" };

function PortalList({
  title,
  intro,
  portals,
}: {
  title: string;
  intro: ReactNode;
  portals: Portal[];
}) {
  return (
    <section style={{ marginBottom: 36 }}>
      <h2 className="section-title">{title}</h2>
      <p
        style={{
          fontSize: 13.5,
          color: "var(--ink-2)",
          lineHeight: 1.6,
          margin: "4px 0 14px",
        }}
      >
        {intro}
      </p>
      <div className="card">
        {portals.map((p, i) => (
          <div
            key={p.url}
            style={{
              padding: "14px 20px",
              borderTop: i > 0 ? "1px solid var(--border)" : undefined,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <a
                href={p.url}
                target="_blank"
                rel="noreferrer"
                style={{
                  fontWeight: 600,
                  fontSize: 14,
                  color: "var(--accent)",
                }}
              >
                {p.name} ↗
              </a>
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                {p.area}
              </span>
            </div>
            <p
              style={{
                fontSize: 13,
                color: "var(--ink-2)",
                lineHeight: 1.6,
                margin: "4px 0 0",
              }}
            >
              {p.what} {p.how}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function MorePortalsPage() {
  const { portals, checkedOn } = await listPortals();
  const checked = new Date(checkedOn).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (
    <div style={{ maxWidth: 760 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>
          More <em>portals</em>
        </h1>
        <p className="subtitle">
          <Link href="/opportunities" style={{ color: "var(--accent)" }}>
            Find tenders
          </Link>{" "}
          already covers Find a Tender, Contracts Finder, Public Contracts
          Scotland, Sell2Wales and ProContract. These are places it can&apos;t
          search for you.
        </p>
      </div>
      <Link
        href="/supplier-lists"
        className="card card-pad"
        style={{ display: "block", marginBottom: 36, color: "inherit" }}
      >
        <strong style={{ color: "var(--accent)" }}>
          Looking for supplier lists to join?
        </strong>
        <p style={{ fontSize: 13, color: "var(--ink-2)", margin: "4px 0 0" }}>
          They have their own page now, with help on the paperwork.
        </p>
      </Link>
      <PortalList
        title="Sites to search"
        intro="Some of the work here never appears on the national sites."
        portals={portals}
      />
      <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
        Links last checked {checked}. Confirm the details on each site before
        you apply.
      </p>
    </div>
  );
}
