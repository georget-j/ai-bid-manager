import Link from "next/link";
import type { ReactNode } from "react";
import { getAiStop, STOP_TEXT } from "@/lib/ai-status";
import { getUsageThisMonth, sharedLimitReached } from "@/lib/ai-usage";

/** For operators, on every page, while nobody or no guest can use the AI. */
export async function AiStoppedNotice() {
  const stop = await getAiStop().catch(() => null);
  if (!stop) return <OurLimitNotice />;

  const { why, link } = STOP_TEXT[stop.reason];
  const since = new Date(stop.since).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <Notice
      title="The AI has stopped working"
      text={`${why} Roofers can't get explanations, drafts or scores until it's put right. First noticed ${since}. Only admins see this, and it goes once the AI works again.`}
    >
      <a
        className="btn primary"
        href={stop.fixUrl}
        target="_blank"
        rel="noreferrer"
        style={{ minHeight: 44 }}
      >
        {link}
      </a>
    </Notice>
  );
}

/** One of our own limits on everyone's use has been reached. */
async function OurLimitNotice() {
  const reached = sharedLimitReached(await getUsageThisMonth().catch(() => []));
  if (!reached) return null;
  const everyone = reached.who === "site";
  return (
    <Notice
      title={
        everyone
          ? "The AI has reached our spending limit"
          : "Guests have reached our AI spending limit"
      }
      text={`${everyone ? "Nobody" : "Nobody without an account"} can get explanations, drafts or scores until ${reached.until}. Check who has used it before raising the limit. Only admins see this.`}
    >
      <Link className="btn primary" href="/admin" style={{ minHeight: 44 }}>
        See who used it
      </Link>
    </Notice>
  );
}

function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div
      role="alert"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 14,
        marginBottom: 20,
        padding: "14px 18px",
        borderRadius: "var(--r-sm)",
        background: "var(--danger-tint)",
        border: "1px solid var(--danger)",
      }}
    >
      <div style={{ flex: "1 1 280px", fontSize: 15, lineHeight: 1.5 }}>
        <strong style={{ display: "block", fontSize: 16 }}>{title}</strong>
        {text}
      </div>
      {children}
    </div>
  );
}
