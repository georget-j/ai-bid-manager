import { isGuest as isGuestUser } from "@/lib/guest";
import { PRODUCT_NAME } from "@/lib/product";
import Link from "next/link";
import { SampleDataLoader } from "@/components/SampleDataLoader";
import { EXTRA_PUBLIC_PAGES, NAV_EXTRA_GROUPS } from "@/components/nav-items";
import { getRequestOrgRole } from "@/lib/org";
import { getAuthUser } from "@/lib/supabase-server";

export const metadata = { title: `Everything else | ${PRODUCT_NAME}` };

export default async function EverythingElsePage() {
  const [user, role] = await Promise.all([
    getAuthUser().catch(() => null),
    getRequestOrgRole().catch(() => null),
  ]);
  const isGuest = isGuestUser(user);
  const canManageTeam = !isGuest && (role === "owner" || role === "admin");

  return (
    <div style={{ maxWidth: 900 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Everything else</h1>
        <p className="subtitle">
          The main site is for roofing tenders. Other trades, grants, investor
          events and tools for bid teams are here.
        </p>
      </div>

      {NAV_EXTRA_GROUPS.map((group) => (
        <section key={group.label} style={{ marginBottom: 32 }}>
          <h2 className="section-title">{group.label}</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: 12,
            }}
          >
            {group.items
              .filter((item) => !item.ownerAdmin || canManageTeam)
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="card"
                  style={{ padding: "14px 16px", textDecoration: "none" }}
                >
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 600,
                      color: "var(--ink)",
                    }}
                  >
                    {item.label}
                  </div>
                  <div
                    style={{
                      fontSize: 14,
                      color: "var(--muted)",
                      lineHeight: 1.5,
                      marginTop: 2,
                    }}
                  >
                    {item.about}
                  </div>
                </Link>
              ))}
          </div>
        </section>
      ))}

      <section style={{ marginBottom: 32 }}>
        <h2 className="section-title">About the full platform</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {EXTRA_PUBLIC_PAGES.map((page) => (
            <Link key={page.href} href={page.href} className="btn">
              {page.label}
            </Link>
          ))}
        </div>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 className="section-title">Technology sample documents</h2>
        <SampleDataLoader set="technology" />
      </section>
    </div>
  );
}
