import { Logo } from "@/components/Logo";
import { CONTACT_EMAIL } from "@/lib/product";
import Link from "next/link";
import type { ReactNode } from "react";

export default function PublicLayout({ children }: { children: ReactNode }) {
  const links = [
    { href: "/how-it-works", label: "How it works" },
    { href: "/pricing", label: "Pricing" },
    { href: "/post-a-job", label: "Post a job" },
    ...(CONTACT_EMAIL ? [{ href: "/contact", label: "Contact" }] : []),
  ];
  return (
    <div
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        background: "var(--bg)",
      }}
    >
      {/* Public nav */}
      <header className="public-head">
        <Link
          href="/"
          style={{
            color: "var(--ink)",
            textDecoration: "none",
          }}
        >
          <Logo />
        </Link>

        <nav>
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              style={{
                fontSize: 13.5,
                color: "var(--ink-2)",
                textDecoration: "none",
              }}
            >
              {label}
            </Link>
          ))}
          <Link href="/login" className="btn primary" style={{ fontSize: 13 }}>
            Sign in
          </Link>
        </nav>
      </header>

      {/* Content */}
      <main
        style={{
          flex: 1,
          padding: "48px 24px",
          maxWidth: 860,
          margin: "0 auto",
          width: "100%",
        }}
      >
        {children}
      </main>

      {/* Footer */}
      <footer
        style={{
          borderTop: "1px solid var(--border)",
          padding: "20px 24px",
          display: "flex",
          gap: 24,
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: 12, color: "var(--muted)" }}>
          Council roofing tenders, found and answered
        </span>
        <div style={{ display: "flex", gap: 20 }}>
          {[
            ...links,
            { href: "/everything-else", label: "Everything else" },
          ].map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              style={{
                fontSize: 12,
                color: "var(--muted)",
                textDecoration: "none",
              }}
            >
              {label}
            </Link>
          ))}
        </div>
      </footer>
    </div>
  );
}
