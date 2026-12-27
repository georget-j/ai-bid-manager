import { getUsageThisMonth, LIMITS, type UsageRow } from "@/lib/ai-usage";
import { getServiceSupabase } from "@/lib/supabase-service";

const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

const TOTALS: Array<{
  who: "site" | "guests";
  label: string;
}> = [
  { who: "site", label: "Everyone" },
  { who: "guests", label: "All guests" },
];

async function firmNames(rows: UsageRow[]): Promise<Map<string, string>> {
  const ids = rows.map((r) => r.who.slice("org:".length));
  if (ids.length === 0) return new Map();
  const { data } = await getServiceSupabase()
    .from("orgs")
    .select("id, name")
    .in("id", ids);
  return new Map((data ?? []).map((org) => [`org:${org.id}`, org.name]));
}

/** What the AI has cost this month, for operators. */
export async function AiCosts() {
  const rows = await getUsageThisMonth().catch(() => null);
  if (!rows) return <p>We couldn&apos;t load this just now.</p>;

  const site = rows.find((r) => r.who === "site");
  const firms = rows.filter((r) => r.who.startsWith("org:"));
  const names = await firmNames(firms);
  const kept = site?.input_tokens
    ? Math.round((100 * site.cached_tokens) / site.input_tokens)
    : 0;
  const head = { padding: "8px 12px 8px 0", textAlign: "left" } as const;
  const cell = { ...head, borderTop: "1px solid var(--border)" } as const;

  return (
    <>
      <p style={{ marginBottom: 16, lineHeight: 1.6 }}>
        {`${kept}% of what we sent was charged at a tenth of the price, because OpenAI had kept it from an earlier request. A firm can use up to ${usd(LIMITS.firm.day)} a day and ${usd(LIMITS.firm.month)} a month, and a guest ${usd(LIMITS.guest.day)} a day and ${usd(LIMITS.guest.month)} a month.`}
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={head}>Who</th>
              <th style={head}>Today</th>
              <th style={head}>This month</th>
            </tr>
          </thead>
          <tbody>
            {TOTALS.map(({ who, label }) => {
              const row = rows.find((r) => r.who === who);
              return (
                <tr key={who}>
                  <td style={cell}>
                    <strong>{label}</strong>
                  </td>
                  <td style={cell}>
                    {`${usd(row?.micros_today ?? 0)} of ${usd(LIMITS[who].day)}`}
                  </td>
                  <td style={cell}>
                    {`${usd(row?.micros ?? 0)} of ${usd(LIMITS[who].month)}`}
                  </td>
                </tr>
              );
            })}
            {firms.map((row) => (
              <tr key={row.who}>
                <td style={cell}>{names.get(row.who) ?? "Deleted account"}</td>
                <td style={cell}>{usd(row.micros_today)}</td>
                <td style={cell}>{usd(row.micros)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
