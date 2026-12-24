import { PRODUCT_NAME } from "@/lib/product";
import type { Metadata } from "next";
import Link from "next/link";

// Authenticated like every other app page — middleware redirects signed-out
// visitors to /login, so this stays a plain server component.

export const metadata: Metadata = {
  title: `Help | ${PRODUCT_NAME}`,
  description:
    "How to find council roofing tenders, draft your answers, and keep your documents private to your team.",
};

// Long-form copy. Plain English only — no internal or engineering words
// (tests/help-content.test.ts scans this file).

const GET_STARTED = [
  {
    title: "Tell us about your business",
    body: "Where you work, the size of job you want, your insurance and your certificates.",
    links: [{ label: "Add your business →", href: "/profile" }],
  },
  {
    title: "Add your documents",
    body: "We write your answers from these and your business details. Start with a past tender response, your policies and certificates, and two or three jobs you're proud of.",
    links: [{ label: "Open my documents →", href: "/documents" }],
  },
];

const TENDERS = [
  {
    title: "Find a job",
    body: "Find work lists open roofing jobs from councils and other public buyers. Best for you shows the ones that suit your business.",
    links: [
      { label: "All open jobs →", href: "/opportunities" },
      { label: "Best for you →", href: "/my-opportunities" },
    ],
  },
  {
    title: "Check it suits you",
    body: "Open a job and press Does it suit us? We compare it with your business and tell you what's missing, before you spend days writing.",
    links: [{ label: "Find work →", href: "/opportunities" }],
  },
  {
    title: "Write your answer",
    body: "Press Start your answer. We list the buyer's questions and draft each answer. If the documents are on the buyer's own site, we show you how to get them and add them here. Read each answer, change what you like, and mark it as done.",
    links: [{ label: "See my bids →", href: "/pipeline" }],
  },
  {
    title: "Download and send",
    body: "Download the finished answer as a Word document and send it on the buyer's own site. Then mark it as sent in My bids.",
    links: [{ label: "See my bids →", href: "/pipeline" }],
  },
  {
    title: "Add a job of your own",
    body: "Been asked to price a job? Add it to My bids and we'll help with the quote, the safety plan or their questions. Only your firm can see it.",
    links: [{ label: "Add a job →", href: "/pipeline/add" }],
  },
];

const GRANTS = [
  {
    title: "Find grants",
    body: "Browse UK grant funding in one place under Find grants, or see Grants matched to you for the grants that fit your organisation, ranked with reasons.",
    links: [{ label: "Find grants →", href: "/grants" }],
  },
  {
    title: "Check you can apply",
    body: "Before you invest any time, we check the funder's rules against your profile and tell you whether you're likely eligible — and exactly what would hold you back if not.",
    links: [{ label: "Grants matched to you →", href: "/my-grants" }],
  },
  {
    title: "Apply step by step",
    body: "Start an application and we guide you through six steps, in order. You can stop and pick it up again any time — your progress is saved, and your applications live in My applications.",
    links: [{ label: "Go to my applications →", href: "/my-applications" }],
  },
];

// Must match the step labels in lib/grants/application-flow.ts —
// tests/help-content.test.ts keeps them in sync.
const GRANT_APPLICATION_STEP_NAMES = [
  "Check you're eligible",
  "What the funder needs",
  "Gather your evidence",
  "Answer the questions",
  "Build your budget",
  "Review & submit",
];

const PRIVACY_FACTS = [
  "Your files are stored privately, for your organisation only.",
  "Only your own team can see or search them.",
  "They are used for one thing: drafting and evidencing your organisation's answers.",
];

function StepBlock({
  n,
  title,
  body,
  links,
}: {
  n: number;
  title: string;
  body: string;
  links: { label: string; href: string }[];
}) {
  return (
    <div className="card card-pad" style={{ marginBottom: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 8,
        }}
      >
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: "color-mix(in oklch, var(--accent) 14%, transparent)",
            color: "var(--accent)",
            fontSize: 14,
            fontWeight: 700,
            fontFamily: "var(--font-mono)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {n}
        </span>
        <span style={{ fontSize: 16, fontWeight: 600, color: "var(--ink)" }}>
          {title}
        </span>
      </div>
      <p
        style={{
          fontSize: 15,
          color: "var(--muted)",
          lineHeight: 1.65,
          marginBottom: 10,
        }}
      >
        {body}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="btn ghost sm">
            {l.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function HelpPage() {
  return (
    <div style={{ maxWidth: 760 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>How to win roofing tenders</h1>
        <p className="subtitle">
          Find council roofing work that suits your firm, get help drafting the
          answers, and check everything before it goes out.
        </p>
      </div>

      <div className="section-title">Get started</div>
      {GET_STARTED.map((s, i) => (
        <StepBlock key={s.title} n={i + 1} {...s} />
      ))}

      <div className="section-title" style={{ marginTop: 36 }}>
        Answering a tender
      </div>
      {TENDERS.map((s, i) => (
        <StepBlock key={s.title} n={i + 1} {...s} />
      ))}

      <div className="section-title" style={{ marginTop: 36 }}>
        Where the answers come from
      </div>
      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <p
          style={{
            fontSize: 15,
            color: "var(--muted)",
            lineHeight: 1.65,
            margin: 0,
          }}
        >
          AI writes each draft from your own details and documents, and shows
          which ones it used. If it can&apos;t find something, it leaves a gap
          for you to fill in. Drafts can still be wrong, so read each one before
          you mark it as done. Nothing is sent without you.
        </p>
      </div>

      <div className="section-title" style={{ marginTop: 36 }}>
        Who can see your documents
      </div>
      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <ul
          style={{
            margin: "0 0 12px",
            paddingLeft: 18,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          {PRIVACY_FACTS.map((f) => (
            <li
              key={f}
              style={{ fontSize: 15, color: "var(--ink)", lineHeight: 1.6 }}
            >
              {f}
            </li>
          ))}
        </ul>
        <Link href="/documents" className="btn ghost sm">
          Open my documents →
        </Link>
      </div>

      <details className="fold card" style={{ marginTop: 36 }}>
        <summary>Applying for grants</summary>
        <div className="fold-body">
          {GRANTS.map((s, i) => (
            <StepBlock key={s.title} n={i + 1} {...s} />
          ))}
          <div className="card card-pad" style={{ marginBottom: 12 }}>
            <p
              style={{
                fontSize: 15,
                fontWeight: 600,
                color: "var(--ink)",
                marginBottom: 8,
              }}
            >
              The six application steps
            </p>
            <ol
              style={{
                margin: 0,
                paddingLeft: 20,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {GRANT_APPLICATION_STEP_NAMES.map((name) => (
                <li
                  key={name}
                  style={{ fontSize: 15, color: "var(--ink)", lineHeight: 1.5 }}
                >
                  {name}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </details>

      <div
        className="card"
        style={{
          padding: "14px 18px",
          background: "var(--bg)",
          marginBottom: 24,
        }}
      >
        <p
          style={{
            fontSize: 14,
            color: "var(--muted)",
            lineHeight: 1.6,
            margin: 0,
          }}
        >
          Other trades, investor events and tools for bid teams are under{" "}
          <Link
            href="/everything-else"
            style={{ color: "var(--accent)", textDecoration: "none" }}
          >
            Everything else
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
