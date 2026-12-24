"use client";

import { useState } from "react";
import Link from "next/link";
import { CopyValue } from "@/components/CopyValue";
import type { BuyerRoute } from "@/lib/buyer-sites";
import type { SignUpDetail } from "@/lib/sign-up-details";

const external = { target: "_blank", rel: "noopener noreferrer" } as const;

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontSize: 16, fontWeight: 600, margin: "0 0 4px" }}>
      {children}
    </p>
  );
}

const text = {
  fontSize: 16,
  lineHeight: 1.6,
  color: "var(--ink-2)",
  margin: "0 0 12px",
};

/** Where this job's documents are, and how to get an account to reach them. */
export function BuyerSiteHelp({
  route,
  joined: joinedAtFirst,
  details,
  files,
  quiet = false,
}: {
  route: BuyerRoute;
  /** The firm says it has an account there. */
  joined: boolean;
  details: SignUpDetail[];
  /** Files the notice names but doesn't link to. */
  files: string[];
  /** Another button on the page is the next thing to do. */
  quiet?: boolean;
}) {
  const main = quiet ? "btn" : "btn primary";
  const [joined, setJoined] = useState(joinedAtFirst);
  const [failed, setFailed] = useState(false);

  async function save(key: string, next: boolean) {
    setJoined(next);
    setFailed(false);
    const res = await fetch("/api/buyer-accounts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, joined: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setJoined(!next);
      setFailed(true);
    }
  }

  const note = route.note && (
    <details style={{ marginBottom: 12 }}>
      <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
        What the buyer says about it
      </summary>
      <p style={{ ...text, whiteSpace: "pre-wrap", margin: "8px 0 0" }}>
        {route.note}
      </p>
    </details>
  );
  const lookFor = files.length > 0 && (
    <details style={{ marginBottom: 12 }}>
      <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
        {files.length === 1 ? "1 file" : `${files.length} files`} to look for
      </summary>
      <ul className="how-to" style={{ marginTop: 8 }}>
        {files.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </details>
  );

  if (route.kind === "email") {
    return (
      <section className="buyer-site">
        <Heading>This buyer takes bids by email</Heading>
        <p style={text}>
          There&apos;s no site to sign up to. If the documents aren&apos;t on
          the notice, ask for them at{" "}
          <a href={`mailto:${route.email}`} style={{ color: "var(--accent)" }}>
            {route.email}
          </a>
          .
        </p>
        {note}
        {lookFor}
      </section>
    );
  }

  if (route.kind === "other") {
    return (
      <section className="buyer-site">
        <Heading>The documents may be on {route.host}</Heading>
        <p style={text}>
          The buyer sends bidders there. You may need to sign up to see
          everything.
        </p>
        {note}
        {lookFor}
        <a href={route.link} className="btn" {...external}>
          Open {route.host} ↗
        </a>
      </section>
    );
  }

  return (
    <section className="buyer-site">
      <Heading>This job is on {route.name}</Heading>
      <p style={text}>
        You need your own {route.free ? "free " : ""}account there to get every
        document and to send your bid.
        {!joined &&
          (route.perBuyer
            ? " Each buyer can have its own version, so you may need to sign up again for another one."
            : " You only sign up once.")}
      </p>
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          minHeight: 44,
          fontSize: 16,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={joined}
          onChange={(e) => save(route.accountKey, e.target.checked)}
          style={{ width: 20, height: 20 }}
        />
        We have an account
      </label>
      {failed && (
        <p role="alert" style={{ ...text, color: "var(--danger)" }}>
          That didn&apos;t save. Try again.
        </p>
      )}

      {!joined && (
        <div style={{ margin: "8px 0 20px" }}>
          <Heading>Sign up</Heading>
          <ol className="how-to">
            {route.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <details style={{ margin: "10px 0 14px" }}>
            <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
              Your details to copy in
            </summary>
            <div style={{ margin: "8px 0" }}>
              {details.map((d) => (
                <CopyValue key={d.label} {...d} />
              ))}
            </div>
            <p style={{ ...text, margin: 0 }}>
              Something missing?{" "}
              <Link href="/profile" style={{ color: "var(--accent)" }}>
                Add it to My business
              </Link>
              .
            </p>
          </details>
          <a href={route.signUp} className={main} {...external}>
            Sign up on {route.name} ↗
          </a>
          {route.help && (
            <p style={{ ...text, margin: "12px 0 0" }}>
              Stuck? Their helpdesk: {route.help}.
            </p>
          )}
        </div>
      )}

      {/* One set of steps at a time: this opens once they can sign in. */}
      <details key={String(joined)} open={joined && !quiet}>
        <summary style={{ cursor: "pointer", fontSize: 16, fontWeight: 600 }}>
          {joined ? "Get the documents" : "Then get the documents"}
        </summary>
        <ol className="how-to" style={{ marginTop: 6 }}>
          {route.getFiles.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        {route.accessCode && (
          <CopyValue
            label="Access code for this job"
            value={route.accessCode}
          />
        )}
      </details>
      <div style={{ marginTop: 12 }}>
        {note}
        {lookFor}
      </div>
      <a href={route.link} className={joined ? main : "btn"} {...external}>
        Open this job ↗
      </a>
    </section>
  );
}
