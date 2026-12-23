import Link from "next/link";
import { CONTACT_EMAIL, PRODUCT_NAME } from "@/lib/product";
export const metadata = {
  title: `Contact | ${PRODUCT_NAME}`,
  description:
    "Get in touch about roofing tenders or anything else on the site.",
};

export default function ContactPage() {
  if (!CONTACT_EMAIL) {
    return (
      <>
        <h1 style={{ fontSize: 36, lineHeight: 1.2, marginBottom: 16 }}>
          Our inbox isn&apos;t open yet.
        </h1>
        <p
          style={{
            fontSize: 16,
            color: "var(--ink-2)",
            lineHeight: 1.7,
            maxWidth: 480,
            marginBottom: 24,
          }}
        >
          We&apos;re setting up a new email address and will put it here once it
          works. You can still look for roofing tenders in the meantime.
        </p>
        <Link href="/opportunities" className="btn primary">
          Find work
        </Link>
      </>
    );
  }

  return (
    <>
      <div style={{ marginBottom: 40 }}>
        <div
          className="eyebrow"
          style={{ marginBottom: 12, color: "var(--accent)" }}
        >
          Contact
        </div>
        <h1
          style={{
            fontFamily: "var(--font-serif)",
            fontSize: 36,
            lineHeight: 1.2,
            marginBottom: 16,
          }}
        >
          Get in touch.
        </h1>
        <p
          style={{
            fontSize: 16,
            color: "var(--ink-2)",
            lineHeight: 1.7,
            maxWidth: 480,
          }}
        >
          Ask us about finding or answering a roofing tender, or about anything
          else on the site.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 32,
        }}
      >
        <div>
          <div className="card card-pad" style={{ marginBottom: 16 }}>
            <div className="eyebrow" style={{ marginBottom: 10 }}>
              Email
            </div>
            <p style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.6 }}>
              Stuck on a tender, or something not working? Email us and we aim
              to reply within one working day.
            </p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              style={{
                display: "inline-block",
                marginTop: 12,
                fontSize: 14,
                color: "var(--accent)",
                textDecoration: "none",
                fontWeight: 500,
              }}
            >
              {CONTACT_EMAIL}
            </a>
          </div>

          <div className="card card-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>
              Office
            </div>
            <p style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.7 }}>
              United Kingdom
            </p>
          </div>
        </div>

        <div className="card card-pad">
          <div className="eyebrow" style={{ marginBottom: 16 }}>
            Send a message
          </div>
          <form
            action={`mailto:${CONTACT_EMAIL}`}
            method="get"
            encType="text/plain"
          >
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 500,
                  marginBottom: 4,
                  color: "var(--ink)",
                }}
              >
                Name
              </label>
              <input
                name="name"
                className="input"
                style={{ width: "100%" }}
                placeholder="Your name"
              />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 500,
                  marginBottom: 4,
                  color: "var(--ink)",
                }}
              >
                Email
              </label>
              <input
                name="email"
                type="email"
                className="input"
                style={{ width: "100%" }}
                placeholder="your@email.com"
              />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 500,
                  marginBottom: 4,
                  color: "var(--ink)",
                }}
              >
                Message
              </label>
              <textarea
                name="body"
                className="input"
                rows={5}
                style={{ width: "100%", resize: "vertical" }}
                placeholder="How can we help?"
              />
            </div>
            <button
              type="submit"
              className="btn primary"
              style={{ width: "100%" }}
            >
              Send message
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
