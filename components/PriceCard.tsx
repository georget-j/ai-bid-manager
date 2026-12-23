import type { ReactNode } from "react";
import { PRICE } from "@/lib/price";

const INCLUDED = [
  "One fee for the whole company, however many people use it",
  "As many tenders as you like",
  "Download your finished responses as Word files in your branding",
  "Download your supplier list paperwork and policies",
  "Keep everything you win. We take no cut",
];

/** The one price, with whatever the page wants people to do next. */
export function PriceCard({ children }: { children: ReactNode }) {
  return (
    <div className="card" style={{ padding: 28, maxWidth: 460 }}>
      <p
        style={{
          margin: 0,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "baseline",
          gap: "4px 10px",
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-serif)",
            fontWeight: 680,
            fontSize: 44,
            lineHeight: 1,
            color: "var(--ink)",
          }}
        >
          {PRICE}
        </span>
        <span style={{ fontSize: 15, color: "var(--ink-2)" }}>
          a month for each company
        </span>
      </p>
      <ul
        style={{
          listStyle: "none",
          margin: "22px 0 24px",
          padding: 0,
          display: "grid",
          gap: 10,
          fontSize: 14.5,
          lineHeight: 1.5,
          color: "var(--ink-2)",
        }}
      >
        {INCLUDED.map((line) => (
          <li key={line} style={{ display: "flex", gap: 10 }}>
            <span aria-hidden style={{ color: "var(--success)" }}>
              ✓
            </span>
            {line}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
