"use client";

// The supplier pack, saved as the firm goes. Each change is sent on its own, in
// order, so a slow connection can't put an old answer back over a new one.

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ErrorAlert } from "@/components/ErrorAlert";
import type { Portal } from "@/lib/portals";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { buildChecklist, DOCUMENTS } from "@/lib/supplier-pack/checklist";
import type { ListStatus, SupplierPack } from "@/lib/supplier-pack/types";
import { Branding } from "./Branding";
import { Jobs } from "./Jobs";
import { PlanPrompt } from "@/components/PlanPrompt";
import { Policies } from "./Policies";
import { SafetyRecord } from "./SafetyRecord";
import { Section, Tick } from "./ui";

const STATUS = {
  ready: { mark: "✓", color: "var(--success)", label: "Ready" },
  check: { mark: "!", color: "var(--warn)", label: "Nearly there" },
  todo: { mark: "○", color: "var(--muted)", label: "To do" },
} as const;

export function PackEditor({
  profile,
  initialPack,
  initialLogo,
  lists,
  locked,
}: {
  profile: OrganisationProfileRow | null;
  initialPack: SupplierPack;
  initialLogo: string | null;
  lists: Portal[];
  /** True until the company has a plan. */
  locked: boolean;
}) {
  const [pack, setPack] = useState(initialPack);
  const [saving, setSaving] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const send = useCallback((request: () => Promise<Response>) => {
    setSaving((n) => n + 1);
    const result = queue.current.then(async () => {
      try {
        const res = await request();
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(body.error);
        }
        setError(null);
        return true;
      } catch (e) {
        setError(
          (e instanceof Error && !(e instanceof TypeError) && e.message) ||
            "That didn’t save. Check your connection and try again.",
        );
        return false;
      } finally {
        setSaving((n) => n - 1);
      }
    });
    queue.current = result.then(() => undefined);
    return result;
  }, []);

  const save = useCallback(
    (fields: Partial<SupplierPack>) => {
      setPack((p) => ({ ...p, ...fields }));
      return send(() =>
        fetch("/api/supplier-pack", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fields),
        }),
      );
    },
    [send],
  );

  const items = useMemo(() => buildChecklist(profile, pack), [profile, pack]);
  const ready = items.filter((i) => i.status === "ready").length;
  const hasName = Boolean(profile?.name?.trim());

  return (
    <>
      {error && (
        <div
          role="alert"
          style={{ position: "sticky", top: 60, zIndex: 5, marginBottom: 16 }}
        >
          <ErrorAlert message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      <Section
        title="What buyers will ask for"
        aside={`${ready} of ${items.length} ready`}
      >
        <div
          className="progress-bar"
          role="progressbar"
          aria-valuenow={ready}
          aria-valuemax={items.length}
          aria-label="Checklist progress"
          style={{ marginBottom: 8 }}
        >
          <div
            className="progress-fill"
            style={{ width: `${(ready / items.length) * 100}%` }}
          />
        </div>
        {items.map((item) => {
          const s = STATUS[item.status];
          return (
            <Link
              key={item.id}
              href={item.href}
              style={{
                display: "flex",
                gap: 12,
                padding: "10px 0",
                borderBottom: "1px solid var(--border)",
                color: "inherit",
              }}
            >
              <span
                title={s.label}
                aria-label={s.label}
                style={{ color: s.color, fontWeight: 700, width: 14 }}
              >
                {s.mark}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 500 }}>
                  {item.label}
                </span>
                <span
                  style={{
                    display: "block",
                    fontSize: 13,
                    color: "var(--muted)",
                    lineHeight: 1.5,
                  }}
                >
                  {item.detail}
                </span>
              </span>
              {item.status !== "ready" && (
                <span style={{ fontSize: 13, color: "var(--accent)" }}>
                  {item.href === "/profile" ? "My business →" : "Below ↓"}
                </span>
              )}
            </Link>
          );
        })}
      </Section>

      <Branding
        firm={profile?.name?.trim() || "Your business"}
        colour={pack.brand_colour}
        initialLogo={initialLogo}
        onColour={(brand_colour) => save({ brand_colour })}
        send={send}
      />

      <Jobs jobs={pack.past_jobs} onSave={(past_jobs) => save({ past_jobs })} />

      <SafetyRecord pack={pack} onSave={save} />

      <Policies
        pack={pack}
        onSave={save}
        hasName={hasName}
        saving={saving > 0}
        locked={locked}
      />

      <Section
        title="Files to have ready"
        hint="You attach these yourself when you apply. Tick what you have to hand."
      >
        {DOCUMENTS.map((d) => (
          <Tick
            key={d.id}
            checked={pack.documents_ready.includes(d.id)}
            onChange={(on) =>
              save({
                documents_ready: on
                  ? [...pack.documents_ready, d.id]
                  : pack.documents_ready.filter((id) => id !== d.id),
              })
            }
            label={d.label}
            note={d.note}
          />
        ))}
      </Section>

      <Section title="Download your pack">
        <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: "0 0 14px" }}>
          One Word file with your details, insurance, past jobs, safety record
          and policies. Anything you haven’t filled in is left out. Read it,
          sign and date each policy, then send it with your certificates.
        </p>
        {hasName && locked ? (
          <PlanPrompt what="download your pack" returnTo="/supplier-lists" />
        ) : hasName ? (
          <a
            href={saving ? undefined : "/api/supplier-pack/export"}
            aria-disabled={saving > 0}
            className="btn primary lg"
            download
          >
            {saving ? "Saving…" : "Download my supplier pack"}
          </a>
        ) : (
          <Link href="/profile" className="btn primary lg">
            Add your business name first
          </Link>
        )}
        <p style={{ fontSize: 13, color: "var(--muted)", margin: "14px 0 0" }}>
          Does the list have its own form?{" "}
          <Link href="/responses" style={{ color: "var(--accent)" }}>
            Upload it in My responses
          </Link>{" "}
          and we’ll draft the answers from what you’ve entered here.
        </p>
      </Section>

      <Section
        title="Lists to apply to"
        hint="You apply on the buyer’s own site, because they need it to come from you."
      >
        {lists.map((list) => (
          <ListRow
            key={list.url}
            list={list}
            status={pack.list_progress[list.url]}
            onStatus={(status) => {
              const { [list.url]: _old, ...rest } = pack.list_progress;
              void _old;
              void save({
                list_progress: status ? { ...rest, [list.url]: status } : rest,
              });
            }}
          />
        ))}
      </Section>
    </>
  );
}

function ListRow({
  list,
  status,
  onStatus,
}: {
  list: Portal;
  status: ListStatus | undefined;
  onStatus: (status: ListStatus | null) => void;
}) {
  return (
    <div style={{ padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <a
          href={list.url}
          target="_blank"
          rel="noreferrer"
          style={{ fontWeight: 600, fontSize: 14, color: "var(--accent)" }}
        >
          {list.name} ↗
        </a>
        <select
          className="input"
          aria-label={`Where you are with ${list.name}`}
          value={status ?? ""}
          onChange={(e) => onStatus((e.target.value as ListStatus) || null)}
          style={{ width: 150, padding: "4px 8px", fontSize: 13 }}
        >
          <option value="">Not applied</option>
          <option value="applied">Applied</option>
          <option value="joined">On the list</option>
        </select>
      </div>
      <p
        style={{
          fontSize: 13,
          color: "var(--ink-2)",
          lineHeight: 1.6,
          margin: "4px 0 0",
        }}
      >
        {list.what} {list.how}{" "}
        <span style={{ color: "var(--muted)" }}>{list.area}.</span>
      </p>
      <p
        style={{
          fontSize: 13,
          color: "var(--ink-2)",
          lineHeight: 1.6,
          margin: "4px 0 0",
        }}
      >
        {list.needs && (
          <>
            <strong>You need:</strong> {list.needs}{" "}
          </>
        )}
        {list.fee && (
          <>
            <strong>Fee:</strong> {list.fee}
          </>
        )}
        {!list.needs && !list.fee && (
          <span style={{ color: "var(--muted)" }}>
            We haven&apos;t read this list&apos;s entry rules or fees yet. Check
            them before you apply.
          </span>
        )}
      </p>
    </div>
  );
}
