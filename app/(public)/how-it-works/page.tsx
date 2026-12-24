import { PRODUCT_NAME } from "@/lib/product";
import Link from "next/link";
import { PRICE } from "@/lib/price";

export const metadata = {
  title: `How it works | ${PRODUCT_NAME}`,
  description:
    "How roofing firms find council roofing tenders and get help writing the response.",
};

const STEPS = [
  {
    title: "See the roofing work on offer",
    body: "We gather tenders from the national tender sites and pick out the roofing jobs: re-roofs, flat roofs, repairs and guttering for councils, schools and housing associations.",
  },
  {
    title: "Tell us about your firm once",
    body: "Add your areas, the size of job you want, your insurance and your accreditations. We use them to show the jobs that suit you, and to help answer the buyer's questions.",
  },
  {
    title: "Get help writing the response",
    body: "Open a job and we pull out the buyer's questions. We draft answers from your own details, past jobs and policies. You check and change every word, and you set the price.",
  },
  {
    title: "Download it and send it to the buyer",
    body: `Downloading takes a plan, at ${PRICE} a month for the whole company. You submit the response through the buyer's own site, because buyers need it to come from your account. We keep your copy here.`,
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <h1
        style={{
          fontFamily: "var(--font-serif)",
          fontSize: 36,
          lineHeight: 1.2,
          marginBottom: 16,
        }}
      >
        Win council roofing work
      </h1>
      <p
        style={{
          fontSize: 16,
          color: "var(--ink-2)",
          lineHeight: 1.7,
          maxWidth: 540,
          marginBottom: 40,
        }}
      >
        Find council, school and housing association roofing jobs, and get help
        with the paperwork. Here&apos;s how it works.
      </p>

      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            style={{
              display: "flex",
              gap: 24,
              padding: "24px 0",
              borderTop: "1px solid var(--border)",
            }}
          >
            <span
              aria-hidden
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 14,
                color: "var(--accent)",
                fontWeight: 600,
                minWidth: 20,
                paddingTop: 4,
              }}
            >
              {i + 1}
            </span>
            <div>
              <h2
                style={{
                  fontFamily: "var(--font-serif)",
                  fontSize: 20,
                  marginBottom: 8,
                }}
              >
                {step.title}
              </h2>
              <p
                style={{
                  fontSize: 14.5,
                  color: "var(--ink-2)",
                  lineHeight: 1.7,
                  maxWidth: 600,
                }}
              >
                {step.body}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <div style={{ marginTop: 24 }}>
        <Link href="/opportunities" className="btn primary">
          See open roofing tenders
        </Link>
      </div>
    </>
  );
}
