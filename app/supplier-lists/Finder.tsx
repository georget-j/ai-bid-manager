"use client";

// Which supplier lists and frameworks a firm can join, best match first.

import { useMemo, useState } from "react";
import Link from "next/link";
import { UK_REGIONS } from "@/app/profile/form-state";
import { ErrorAlert } from "@/components/ErrorAlert";
import type { Portal } from "@/lib/portals";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import type { OpenFramework } from "@/lib/supplier-pack/frameworks";
import {
  coversPlaces,
  isOpen,
  matchList,
  sortMatches,
  type AskStatus,
  type MatchedList,
} from "@/lib/supplier-pack/match";
import type { ListStatus, SupplierPack } from "@/lib/supplier-pack/types";
import { Section } from "./ui";

const MARK: Record<AskStatus, { mark: string; color: string; note: string }> = {
  have: { mark: "✓", color: "var(--success)", note: "You have this" },
  check: { mark: "?", color: "var(--warn)", note: "Check yours" },
  missing: { mark: "○", color: "var(--muted)", note: "Not in your details" },
};

const FIRST = 5;
const MINE = "mine";
const ANYWHERE = "anywhere";

const small = { fontSize: 13, lineHeight: 1.6, margin: "4px 0 0" } as const;

function day(iso: string, options?: Intl.DateTimeFormatOptions): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
    ...options,
  });
}

function verdict({ asks, fit }: MatchedList): { text: string; tone: string } {
  if (fit === "unknown") return { text: "Rules not known", tone: "" };
  if (fit === "ready") {
    return { text: "You have what it lists", tone: "success" };
  }
  const missing = asks.filter((a) => a.status === "missing").length;
  return {
    text: missing > 0 ? `${missing} to sort out` : "Check yours",
    tone: "warn",
  };
}

export function Finder({
  profile,
  pack,
  lists,
  frameworks,
}: {
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
  lists: Portal[];
  /** Null when they couldn't be loaded. */
  frameworks: OpenFramework[] | null;
}) {
  const mine = useMemo(() => profile?.regions ?? [], [profile]);
  const [area, setArea] = useState(mine.length > 0 ? MINE : ANYWHERE);
  const [showAll, setShowAll] = useState(false);
  const [progress, setProgress] = useState(pack.list_progress);
  const [error, setError] = useState<string | null>(null);

  const wanted = useMemo(
    () => (area === MINE ? mine : area === ANYWHERE ? [] : [area]),
    [area, mine],
  );

  const { open, closed } = useMemo(() => {
    const here = lists.filter((l) =>
      coversPlaces({ region: l.places }, wanted),
    );
    return {
      open: sortMatches(
        here
          .filter((l) => isOpen(l))
          .map((l) => matchList(l, { profile, pack })),
      ),
      closed: here.filter((l) => !isOpen(l)),
    };
  }, [lists, wanted, profile, pack]);

  const soon = frameworks?.filter((f) => coversPlaces(f, wanted)) ?? [];
  const shown = showAll ? open : open.slice(0, FIRST);
  const hasDetails =
    Boolean(profile?.insurance) ||
    [...(profile?.accreditations ?? []), ...(profile?.certifications ?? [])]
      .length > 0;

  async function setStatus(url: string, status: ListStatus | null) {
    const before = progress;
    const { [url]: _old, ...rest } = before;
    void _old;
    const next = status ? { ...rest, [url]: status } : rest;
    setProgress(next);
    setError(null);
    const saved = await fetch("/api/supplier-pack", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ list_progress: next }),
    }).then(
      (res) => res.ok,
      () => false,
    );
    if (!saved) {
      setProgress(before);
      setError("That didn’t save. Check your connection and try again.");
    }
  }

  return (
    <>
      {error && (
        <div role="alert" style={{ marginBottom: 16 }}>
          <ErrorAlert message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontSize: 14,
          marginBottom: 16,
        }}
      >
        Show lists for
        <select
          className="input"
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setShowAll(false);
          }}
          style={{ width: "auto", minWidth: 0, flex: "0 1 240px" }}
        >
          {mine.length > 0 && <option value={MINE}>Where I work</option>}
          <option value={ANYWHERE}>Anywhere in the UK</option>
          {UK_REGIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>

      <Section
        title="Open now"
        aside={`${open.length} ${open.length === 1 ? "list" : "lists"}`}
        hint={
          hasDetails ? (
            "You can apply to these at any time. The best matches for you come first."
          ) : (
            <>
              You can apply to these at any time. Add your insurance and
              certificates in{" "}
              <Link href="/profile" style={{ color: "var(--accent)" }}>
                My business
              </Link>{" "}
              to see which you match.
            </>
          )
        }
      >
        {shown.map((match) => (
          <ListRow
            key={match.list.url}
            match={match}
            status={progress[match.list.url]}
            onStatus={(status) => void setStatus(match.list.url, status)}
          />
        ))}
        {open.length > shown.length && (
          <button
            type="button"
            className="btn"
            style={{ marginTop: 14 }}
            onClick={() => setShowAll(true)}
          >
            Show {open.length - shown.length} more
          </button>
        )}
      </Section>

      <Section
        title="Frameworks with a deadline"
        hint="These choose their firms once, then usually close for years. Each one includes roofing."
      >
        {frameworks === null ? (
          <p style={{ ...small, color: "var(--muted)" }}>
            We couldn’t load these. Try again in a minute.
          </p>
        ) : soon.length === 0 ? (
          <p style={{ ...small, color: "var(--muted)" }}>
            None here at the moment. New ones appear as buyers publish them.
          </p>
        ) : (
          soon.map((f) => <FrameworkRow key={f.id} framework={f} />)
        )}
      </Section>

      {closed.length > 0 && (
        <details className="card card-pad" style={{ marginBottom: 20 }}>
          <summary style={{ cursor: "pointer", fontSize: 15, fontWeight: 600 }}>
            Closed for now ({closed.length})
          </summary>
          {closed.map((list) => (
            <ClosedRow key={list.url} list={list} />
          ))}
        </details>
      )}
    </>
  );
}

const rowStyle = {
  padding: "14px 0",
  borderBottom: "1px solid var(--border)",
} as const;

/** Something changed after the facts were read, so the firm should look for itself. */
function ChangedNote({ list }: { list: Portal }) {
  if (!list.page_changed_on || list.page_changed_on <= list.checked_on) {
    return null;
  }
  return (
    <p style={{ ...small, color: "var(--warn)" }}>
      The buyer’s page or notice changed around {day(list.page_changed_on)},
      after we last read it. Check the details before you apply.
    </p>
  );
}

function Facts({ list }: { list: Portal }) {
  if (list.found_automatically && list.source_url) {
    return (
      <p style={{ ...small, fontSize: 12.5, color: "var(--muted)" }}>
        Added automatically from{" "}
        <a
          href={list.source_url}
          target="_blank"
          rel="noreferrer"
          style={{ color: "var(--accent)" }}
        >
          the buyer’s notice ↗
        </a>{" "}
        of {day(list.checked_on)}. Nobody has read it through yet.
      </p>
    );
  }
  return (
    <p style={{ ...small, fontSize: 12.5, color: "var(--muted)" }}>
      {list.source_url && (
        <>
          <a
            href={list.source_url}
            target="_blank"
            rel="noreferrer"
            style={{ color: "var(--accent)" }}
          >
            Where we read this ↗
          </a>
          , checked{" "}
        </>
      )}
      {!list.source_url && "Checked "}
      {day(list.checked_on)}.
    </p>
  );
}

function ListRow({
  match,
  status,
  onStatus,
}: {
  match: MatchedList;
  status: ListStatus | undefined;
  onStatus: (status: ListStatus | null) => void;
}) {
  const { list, asks } = match;
  const v = verdict(match);
  return (
    <div style={rowStyle}>
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ fontSize: 14.5, fontWeight: 600, margin: 0 }}>
            {list.name}
          </h3>
          <p style={{ ...small, color: "var(--muted)" }}>
            {list.area}
            {list.closes_on &&
              `. Open until ${day(list.closes_on, { day: undefined })}`}
          </p>
          <span className={`badge ${v.tone}`} style={{ marginTop: 6 }}>
            {v.text}
          </span>
        </div>
        <a
          href={list.url}
          target="_blank"
          rel="noreferrer"
          className="btn primary sm"
          aria-label={`Apply to ${list.name}`}
        >
          Apply ↗
        </a>
      </div>
      {asks.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "8px 0 0" }}>
          {asks.map((ask) => {
            const m = MARK[ask.status];
            return (
              <li key={ask.id} style={{ ...small, margin: 0 }}>
                <span
                  role="img"
                  aria-label={m.note}
                  title={m.note}
                  style={{
                    color: m.color,
                    fontWeight: 700,
                    display: "inline-block",
                    width: 18,
                  }}
                >
                  {m.mark}
                </span>
                {ask.label}
              </li>
            );
          })}
        </ul>
      )}
      {(asks.length === 0 || list.needs) && (
        <p style={{ ...small, color: "var(--ink-2)" }}>
          {asks.length === 0 && "You see the full rules when you register. "}
          {list.needs}
        </p>
      )}
      <ChangedNote list={list} />
      <p style={{ ...small, color: "var(--ink-2)" }}>
        <strong>Cost:</strong> {list.fee ?? "not stated where we looked."}
      </p>
      <details style={{ marginTop: 6 }}>
        <summary
          style={{ cursor: "pointer", fontSize: 13, color: "var(--accent)" }}
        >
          {status === "joined"
            ? "You’re on this list"
            : status === "applied"
              ? "You’ve applied"
              : "What it covers and how to apply"}
        </summary>
        <p style={{ ...small, color: "var(--ink-2)" }}>
          {list.what} {list.how}
        </p>
        <Facts list={list} />
        <select
          className="input"
          aria-label={`Where you are with ${list.name}`}
          value={status ?? ""}
          onChange={(e) => onStatus((e.target.value as ListStatus) || null)}
          style={{ width: 150, padding: "4px 8px", fontSize: 13, marginTop: 8 }}
        >
          <option value="">Not applied</option>
          <option value="applied">Applied</option>
          <option value="joined">On the list</option>
        </select>
      </details>
    </div>
  );
}

function FrameworkRow({ framework: f }: { framework: OpenFramework }) {
  return (
    <div
      style={{
        ...rowStyle,
        display: "flex",
        gap: 16,
        alignItems: "flex-start",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3
          style={{
            fontSize: 14.5,
            fontWeight: 600,
            margin: 0,
            overflowWrap: "anywhere",
          }}
        >
          {f.title}
        </h3>
        <p style={{ ...small, color: "var(--muted)" }}>
          {[f.buyer, f.place].filter(Boolean).join(", ")}
        </p>
        <p style={{ ...small, color: "var(--ink-2)" }}>
          {f.announced
            ? `Not open yet. ${f.deadline ? `Bids expected by ${day(f.deadline)}.` : "No date given."}`
            : `Apply by ${day(f.deadline!)}.`}
        </p>
      </div>
      <Link
        href={`/opportunities/${f.id}`}
        className="btn sm"
        aria-label={`See ${f.title}`}
      >
        See details
      </Link>
    </div>
  );
}

function ClosedRow({ list }: { list: Portal }) {
  return (
    <div style={rowStyle}>
      <a
        href={list.url}
        target="_blank"
        rel="noreferrer"
        style={{ fontWeight: 600, fontSize: 14, color: "var(--accent)" }}
      >
        {list.name} ↗
      </a>
      <p style={{ ...small, color: "var(--ink-2)" }}>
        {list.is_open ? "Its last day has passed." : list.opens_next} {list.how}
      </p>
      {(list.needs || list.fee) && (
        <p style={{ ...small, color: "var(--ink-2)" }}>
          {list.needs} {list.fee && `Cost: ${list.fee}`}
        </p>
      )}
      <ChangedNote list={list} />
      <Facts list={list} />
    </div>
  );
}
