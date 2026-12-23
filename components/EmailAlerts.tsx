"use client";

import { useEffect, useState } from "react";
import { UK_REGIONS } from "@/app/profile/form-state";

interface State {
  available: boolean;
  status: "waiting" | "on" | "off";
  email: string;
  regions: string[];
}

const LINE = {
  off: "Email me new roofing jobs",
  waiting: "Check your email to finish turning on job emails",
  on: "Job emails are on",
};

/**
 * The switch for the morning email: one line that opens to a short form. It loads
 * and saves by itself, so it can sit on any page. It shows nothing until an email
 * account is connected.
 */
export function EmailAlerts() {
  const [state, setState] = useState<State | null>(null);
  const [email, setEmail] = useState("");
  const [regions, setRegions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function show(next: State) {
    setState(next);
    setEmail(next.email);
    setRegions(next.regions);
    setEditing(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/email-alerts")
      .then((r) => (r.ok ? r.json() : null))
      .then((s: State | null) => {
        if (!cancelled && s?.available) show(s);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(method: "POST" | "DELETE") {
    setSaving(true);
    setProblem(null);
    try {
      const res = await fetch("/api/email-alerts", {
        method,
        headers: { "Content-Type": "application/json" },
        ...(method === "POST" && { body: JSON.stringify({ email, regions }) }),
      });
      const body = await res.json();
      if (res.ok) show(body);
      else setProblem(body.error ?? "That didn't work. Please try again.");
    } catch {
      setProblem("That didn't work. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!state) return null;

  const { status } = state;
  const where =
    state.regions.length > 0 ? state.regions.join(", ") : "the whole UK";
  const form = status === "off" || editing;

  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="email-alerts"
        onClick={() => setOpen(!open)}
        style={{
          display: "flex",
          width: "100%",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          padding: "12px 20px",
          textAlign: "left",
          fontSize: 15,
          fontWeight: 500,
          color: "var(--accent)",
        }}
      >
        {LINE[status]}
        <span aria-hidden>{open ? "−" : "+"}</span>
      </button>
      <div id="email-alerts" hidden={!open} style={{ padding: "0 20px 20px" }}>
        <p
          style={{
            fontSize: 15,
            color: "var(--ink-2)",
            margin: "0 0 16px",
            overflowWrap: "anywhere",
          }}
        >
          {status === "on" && (
            <>
              New roofing tenders in {where}, sent to {state.email}. We leave
              out any that don&apos;t match what you told us in My business.
            </>
          )}
          {status === "waiting" && (
            <>
              We sent a link to {state.email}. Open it and press the button to
              start. If it isn&apos;t there, look in your junk folder.
            </>
          )}
          {status === "off" && (
            <>
              One email in the morning, only on days when there&apos;s something
              new.
            </>
          )}
        </p>

        {form ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save("POST");
            }}
          >
            <label
              htmlFor="alert-email"
              style={{ display: "block", fontWeight: 500, marginBottom: 4 }}
            >
              Your email
            </label>
            <input
              id="alert-email"
              className="input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ width: "100%", maxWidth: 380, marginBottom: 16 }}
            />
            <fieldset style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
              <legend style={{ fontWeight: 500, padding: 0, marginBottom: 6 }}>
                Where do you work?{" "}
                <span style={{ fontWeight: 400, color: "var(--muted)" }}>
                  Pick none for the whole UK.
                </span>
              </legend>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {[...new Set([...UK_REGIONS, ...regions])].map((region) => {
                  const picked = regions.includes(region);
                  return (
                    <button
                      key={region}
                      type="button"
                      aria-pressed={picked}
                      onClick={() =>
                        setRegions(
                          picked
                            ? regions.filter((r) => r !== region)
                            : [...regions, region],
                        )
                      }
                      style={{
                        fontSize: 15,
                        padding: "6px 12px",
                        borderRadius: 999,
                        border: `1px solid ${picked ? "var(--accent)" : "var(--border-strong)"}`,
                        background: picked ? "var(--accent)" : "transparent",
                        color: picked ? "#fff" : "var(--ink-2)",
                      }}
                    >
                      {region}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <button type="submit" className="btn accent" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save" : "Turn on emails"}
            </button>
            {editing && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => show(state)}
                style={{ marginLeft: 8 }}
              >
                Cancel
              </button>
            )}
          </form>
        ) : (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {status === "waiting" && (
              <button
                className="btn"
                disabled={saving}
                onClick={() => save("POST")}
              >
                Send it again
              </button>
            )}
            <button className="btn" onClick={() => setEditing(true)}>
              {status === "on" ? "Change" : "Use a different address"}
            </button>
            {status === "on" && (
              <button
                className="btn"
                disabled={saving}
                onClick={() => save("DELETE")}
              >
                Turn off
              </button>
            )}
          </div>
        )}
        {problem && (
          <p
            role="alert"
            style={{
              margin: "12px 0 0",
              color: "var(--danger)",
              fontSize: 15,
            }}
          >
            {problem}
          </p>
        )}
      </div>
    </section>
  );
}
