"use client";

import { useEffect, useState } from "react";
import { byImportance } from "@/lib/answer-limits";
import { nameOf, type BidTeam, type TeamFields } from "@/lib/bid-team";

interface Row extends TeamFields {
  id: string;
  question_text: string;
  question_class: string;
  weighting?: string | null;
  is_mandatory: boolean;
  priority: string | null;
}

/** Everyone in the firm, as a drop-down. */
function PersonSelect({
  label,
  team,
  value,
  none,
  disabled,
  onChange,
}: {
  label: string;
  team: BidTeam;
  value: string;
  /** What to call nobody. */
  none: string;
  disabled: boolean;
  onChange: (id: string | null) => void;
}) {
  return (
    <select
      className="input"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
      style={{ flex: "0 1 200px", minWidth: 140 }}
    >
      <option value="">{none}</option>
      {team.people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
          {p.id === team.me ? " (you)" : ""}
        </option>
      ))}
    </select>
  );
}

const line = {
  display: "flex",
  gap: "8px 16px",
  alignItems: "center",
  justifyContent: "space-between",
  flexWrap: "wrap",
  padding: "12px 0",
  borderTop: "1px solid var(--border)",
} as const;

/** Who writes which answers, and who signs them off. Only for firms of two or more. */
export function TeamShare({
  opportunityId,
  team,
  refreshKey,
  onTeam,
  onShared,
}: {
  opportunityId: string;
  team: BidTeam;
  /** Changes when an answer is finished, which can give it to someone. */
  refreshKey: number;
  onTeam: (team: BidTeam) => void;
  onShared: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/opportunities/${opportunityId}/questions`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: { questions: Row[] }) => {
        if (cancelled) return;
        // In the order they come below: requirements, then questions.
        setRows(
          ["requirement", "question"].flatMap((kind) =>
            data.questions
              .filter((q) => q.question_class === kind)
              .sort(byImportance),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setError("We couldn't load the questions. Refresh the page.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [opportunityId, refreshKey]);

  async function save(change: object): Promise<boolean> {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/opportunities/${opportunityId}/team`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as {
      team?: BidTeam;
      error?: string;
    } | null;
    setSaving(false);
    if (!res?.ok || !data?.team) {
      setError(data?.error ?? "That didn't save. Try again.");
      return false;
    }
    onTeam(data.team);
    return true;
  }

  async function give(ids: string[], to: string | null) {
    if (!(await save({ questions: ids, to }))) return;
    setRows((all) =>
      all.map((r) => (ids.includes(r.id) ? { ...r, assigned_to: to } : r)),
    );
    onShared();
  }

  const checker = nameOf(team, team.checker);
  const free = rows.filter((r) => !nameOf(team, r.assigned_to));
  const shared = rows.length - free.length;
  const summary = [
    shared > 0 && `${shared} of ${rows.length} shared out`,
    checker && `${checker === "you" ? "you sign" : `${checker} signs`} off`,
  ].filter(Boolean);

  return (
    <details className="card fold" style={{ marginBottom: 0 }}>
      <summary>
        Share this bid with your team
        {summary.length > 0 && (
          <span style={{ fontWeight: 400, color: "var(--muted)" }}>
            {" "}
            ({summary.join(", ")})
          </span>
        )}
      </summary>
      <div className="fold-body">
        <div style={{ ...line, borderTop: "none", paddingTop: 0 }}>
          <div style={{ flex: "1 1 260px" }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>
              Who signs off the answers?
            </div>
            <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "2px 0" }}>
              {team.canChangeChecker
                ? "They read each answer once it's done. The bid can't be downloaded to send until they've signed them all off."
                : `Only ${checker}, an owner or an admin can change this.`}
            </p>
          </div>
          <PersonSelect
            label="Who signs off the answers?"
            team={team}
            value={team.checker ?? ""}
            none="Nobody needs to"
            disabled={saving || !team.canChangeChecker}
            onChange={(id) => save({ checker: id })}
          />
        </div>
        <div style={line}>
          <div style={{ flex: "1 1 260px", fontSize: 16, fontWeight: 600 }}>
            Who writes what?
          </div>
          {free.length > 1 && (
            <PersonSelect
              label="Give the rest to one person"
              team={team}
              value=""
              none={`Give all ${free.length}${shared > 0 ? " left" : ""} to…`}
              disabled={saving}
              onChange={(id) =>
                id &&
                give(
                  free.map((r) => r.id),
                  id,
                )
              }
            />
          )}
        </div>
        {error && (
          <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
            {error}
          </p>
        )}
        {rows.map((r) => (
          <div key={r.id} style={line}>
            <div style={{ flex: "1 1 260px", fontSize: 15 }}>
              <span className="clamp-2">{r.question_text}</span>
              {r.weighting && (
                <span className="row-meta" style={{ display: "block" }}>
                  Worth {r.weighting}
                </span>
              )}
            </div>
            <PersonSelect
              label={`Who writes: ${r.question_text}`}
              team={team}
              value={nameOf(team, r.assigned_to) ? r.assigned_to! : ""}
              none="Anyone"
              disabled={saving}
              onChange={(id) => give([r.id], id)}
            />
          </div>
        ))}
      </div>
    </details>
  );
}
