import { getAiStop, STOP_TEXT } from "@/lib/ai-status";

/** For operators, on every page, while OpenAI is refusing us. */
export async function AiStoppedNotice() {
  const stop = await getAiStop().catch(() => null);
  if (!stop) return null;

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
        <strong style={{ display: "block", fontSize: 16 }}>
          The AI has stopped working
        </strong>
        {why} Roofers can&apos;t get explanations, drafts or scores until
        it&apos;s put right. First noticed {since}. Only admins see this, and it
        goes once the AI works again.
      </div>
      <a
        className="btn primary"
        href={stop.fixUrl}
        target="_blank"
        rel="noreferrer"
        style={{ minHeight: 44 }}
      >
        {link}
      </a>
    </div>
  );
}
