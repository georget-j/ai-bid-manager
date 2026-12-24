import type { ReactNode } from "react";
import Link from "next/link";
import { BUYER_SITES } from "@/lib/buyer-sites";
import { listPortals, type Portal } from "@/lib/portals";

export const dynamic = "force-dynamic";

export const metadata = { title: "Other sites with roofing work" };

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
          fontSize: 15,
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
                  fontSize: 16,
                  color: "var(--accent)",
                }}
              >
                {p.name} ↗
              </a>
              <span style={{ fontSize: 14, color: "var(--muted)" }}>
                {p.area}
              </span>
            </div>
            <p
              style={{
                fontSize: 15,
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
  const checked =
    checkedOn &&
    new Date(checkedOn).toLocaleDateString("en-GB", {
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
          Other sites with <em>roofing work</em>
        </h1>
        <p className="subtitle">
          <Link href="/opportunities" style={{ color: "var(--accent)" }}>
            Find work
          </Link>{" "}
          already covers Find a Tender, Contracts Finder, Public Contracts
          Scotland, Sell2Wales and ProContract. These are places it can&apos;t
          search for you.
        </p>
      </div>
      <PortalList
        title="Sites to search"
        intro="Some of the work here never appears on the national sites."
        portals={portals}
      />
      <section style={{ marginBottom: 36 }} id="buyers-sites">
        <h2 className="section-title">Sites buyers send you to</h2>
        <p
          style={{
            fontSize: 15,
            color: "var(--ink-2)",
            lineHeight: 1.6,
            margin: "4px 0 14px",
          }}
        >
          Buyers put their documents behind a sign-in on these. Sign up before
          you need to, because some take a day or two to let you in. Each job
          shows the site it uses and what to do there.
        </p>
        <div className="card">
          {BUYER_SITES.map((site) => (
            <details key={site.id} className="fold" style={{ margin: 0 }}>
              <summary>
                {site.name}
                <span
                  style={{
                    display: "block",
                    fontSize: 14,
                    fontWeight: 400,
                    color: "var(--muted)",
                  }}
                >
                  {site.who}
                </span>
              </summary>
              <div className="fold-body">
                <ol className="how-to">
                  {site.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                {site.home ? (
                  <a
                    href={site.signUp ?? site.home}
                    target="_blank"
                    rel="noreferrer"
                    className="btn"
                    style={{ marginTop: 10 }}
                  >
                    {site.free ? "Sign up free" : "Sign up"} ↗
                  </a>
                ) : (
                  <p style={{ fontSize: 15, color: "var(--ink-2)" }}>
                    Each buyer has its own version, so sign up from the job.
                  </p>
                )}
              </div>
            </details>
          ))}
        </div>
      </section>
      <p style={{ fontSize: 14, color: "var(--muted)" }}>
        {checked && `Links last checked ${checked}. `}Check the details on each
        site before you apply.
      </p>
    </div>
  );
}
