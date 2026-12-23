// The things that stop a small roofing firm applying, answered before it starts.
// Each answer is checked against the source in docs/SUPPLIER_PACK.md.

import type { ReactNode } from "react";

const link = (href: string, text: string) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    style={{ color: "var(--accent)" }}
  >
    {text}
  </a>
);

const GUIDANCE =
  "https://www.gov.uk/government/publications/procurement-act-2023-guidance-documents-define-phase/guidance-dynamic-markets-html";

const WORRIES: { question: string; answer: ReactNode }[] = [
  {
    question: "I haven’t got time for all this paperwork",
    answer:
      "Most lists ask for the same things: your details, insurance, past jobs and policies. You enter them once here and reuse them. The policies are written for you from boxes you tick.",
  },
  {
    question: "We’re too small",
    answer: (
      <>
        Firms with fewer than five employees don’t have to write down a health
        and safety policy{" "}
        {link("https://www.hse.gov.uk/simple-health-safety/policy/", "by law")}.
        Buyers often still ask, and the standard assessment for building firms
        accepts a short statement from a firm your size.
      </>
    ),
  },
  {
    question: "Will it cost me anything to join?",
    answer: (
      <>
        On the open lists called dynamic markets, public buyers{" "}
        {link(GUIDANCE, "can’t charge you to join")}. Some take a percentage
        from firms that win work, so check before you apply. Utility companies
        and private lists can have other rules.
      </>
    ),
  },
  {
    question: "Do I have to buy more insurance first?",
    answer: (
      <>
        Not usually to join a dynamic market. Buyers{" "}
        {link(GUIDANCE, "can’t insist")} that cover for a contract is in place
        before they award it. You do need to be able to get it. If you employ
        anyone, you already need employers’ liability cover.
      </>
    ),
  },
  {
    question: "My accounts aren’t audited",
    answer: (
      <>
        That’s normal for a small firm. On a dynamic market, buyers{" "}
        {link(GUIDANCE, "can’t ask for audited accounts")} if the law doesn’t
        make you have them.
      </>
    ),
  },
  {
    question: "What if I say something that isn’t true?",
    answer:
      "Nothing is ticked for you, and only what you tick goes in. Read each policy before you sign it, because a buyer can check that you do what it says.",
  },
  {
    question: "Does joining mean I’ll get work?",
    answer:
      "No. It means you get asked. You then compete for each job, and you can turn down any that don’t suit you unless the list’s rules say otherwise.",
  },
];

export function Worries() {
  return (
    <section style={{ marginBottom: 28 }}>
      <h2 className="section-title">What usually puts roofers off</h2>
      <div className="card">
        {WORRIES.map((w, i) => (
          <details
            key={w.question}
            style={{
              padding: "12px 20px",
              borderTop: i > 0 ? "1px solid var(--border)" : undefined,
            }}
          >
            <summary
              style={{ cursor: "pointer", fontSize: 14, fontWeight: 500 }}
            >
              {w.question}
            </summary>
            <p
              style={{
                fontSize: 13.5,
                color: "var(--ink-2)",
                lineHeight: 1.6,
                margin: "8px 0 2px",
              }}
            >
              {w.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
