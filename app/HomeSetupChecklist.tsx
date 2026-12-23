// "Get set up" card on the home page. Server component — the steps are derived
// per-request by lib/setup-flow.ts, and the card hides itself once everything is
// done (no stored "dismissed" flag needed; finished users simply never see it).

import Link from "next/link";
import type { SetupFlow } from "@/lib/setup-flow";

export function HomeSetupChecklist({ setup }: { setup: SetupFlow }) {
  if (setup.allDone) return null;

  return (
    <section style={{ marginBottom: 36 }}>
      <div
        className="section-title"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span>Get set up</span>
        <span style={{ fontSize: 14, color: "var(--muted)", fontWeight: 400 }}>
          {setup.doneCount} of {setup.steps.length} done
        </span>
      </div>
      <div className="card" style={{ overflow: "hidden" }}>
        {setup.steps.map((step) => {
          const done = step.status === "done";
          const isNext = setup.nextStep?.key === step.key;
          return (
            <Link
              key={step.key}
              href={step.href}
              className="row-link"
              style={{ background: isNext ? "var(--accent-tint)" : undefined }}
            >
              <span className="row-main">
                <span className="row-title">{step.label}</span>
                <div className="row-meta">{done ? step.detail : step.help}</div>
              </span>
              {isNext ? (
                <span className="btn accent">
                  {setup.doneCount === 0 ? "Start" : "Next"}
                </span>
              ) : (
                <span className="row-side">
                  {done ? "Done" : "Not started"}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
