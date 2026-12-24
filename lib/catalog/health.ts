export interface SourceHealth {
  name: string;
  display_name: string;
  cadence_minutes: number;
  complete_to: string | null;
  last_run_at: string | null;
  next_due_at: string;
  catching_up: boolean;
  failures: number;
  last_error: string | null;
}

export interface CatalogHealth {
  database_bytes: number;
  notices: number;
  notice_bytes: number;
  live_tenders: number;
  sources: SourceHealth[];
  manual_due: Array<{ name: string; url: string; checked_on: string }>;
}

/**
 * How a source is doing. "Late" allows a day on top of its schedule, because the
 * built-in timer only runs once a day until the half-hourly one is set up.
 */
export function sourceState(
  s: SourceHealth,
  now: Date,
): "failing" | "late" | "catching up" | "up to date" {
  if (s.failures > 0) return "failing";
  if (s.catching_up) return "catching up";
  const allowed = (s.cadence_minutes + 26 * 60) * 60_000;
  if (!s.complete_to || now.getTime() - Date.parse(s.complete_to) > allowed) {
    return "late";
  }
  return "up to date";
}

export function formatSize(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

export function formatCadence(minutes: number): string {
  if (minutes >= 7 * 24 * 60) return "Weekly";
  if (minutes >= 20 * 60) return "Daily";
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "Hourly" : `Every ${hours} hours`;
}
