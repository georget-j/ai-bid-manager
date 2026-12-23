"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { UK_REGIONS } from "@/app/profile/form-state";
import { writeIntroduction } from "@/lib/introduction";
import { buyersIn, type BoughtJob, type LocalBuyer } from "@/lib/buyers-near";
import type {
  HowBought,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import type { SupplierPack } from "@/lib/supplier-pack/types";

const FIRST = 10;
const FIRST_JOBS = 5;
const MINE = "mine";
const ANYWHERE = "anywhere";

const HOW: Record<HowBought, string> = {
  advertised: "Advertised to everyone",
  invited: "Only firms the buyer asked could price it",
  list: "From a list of approved firms",
  direct: "Went straight to one firm",
};

const small = { fontSize: 14, lineHeight: 1.6, margin: "2px 0 0" } as const;

function money(n: number): string {
  if (n >= 1_000_000) return `£${Number((n / 1_000_000).toFixed(1))}m`;
  if (n >= 1_000) return `£${Math.round(n / 1_000)}k`;
  return `£${Math.round(n)}`;
}

function month(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });
}

/** "4 roofing contracts, £35k to £350k. 3 weren’t advertised." */
function summary(jobs: BoughtJob[]): string {
  const count = `${jobs.length} roofing contract${jobs.length === 1 ? "" : "s"}`;
  const values = jobs.flatMap((j) => j.value ?? []).sort((a, b) => a - b);
  const [low, high] = [values[0], values.at(-1)].map((v) => v && money(v));
  const range = !low ? "" : low === high ? `, ${low}` : `, ${low} to ${high}`;
  const quiet = jobs.filter(
    (j) => j.howBought && j.howBought !== "advertised",
  ).length;
  const note =
    quiet === 0
      ? ""
      : jobs.length === 1
        ? " It wasn’t advertised."
        : ` ${quiet} ${quiet === 1 ? "wasn’t" : "weren’t"} advertised.`;
  return `${count}${range}.${note}`;
}

export function BuyerList({
  buyers,
  profile,
  pack,
}: {
  buyers: LocalBuyer[];
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const mine = useMemo(() => profile?.regions ?? [], [profile]);
  const [area, setArea] = useState(mine.length > 0 ? MINE : ANYWHERE);
  const [showAll, setShowAll] = useState(false);
  const here = useMemo(
    () =>
      buyersIn(buyers, area === MINE ? mine : area === ANYWHERE ? [] : [area]),
    [buyers, area, mine],
  );
  const shown = showAll ? here : here.slice(0, FIRST);

  return (
    <>
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontSize: 15,
          marginBottom: 16,
        }}
      >
        Show buyers in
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

      {here.length === 0 ? (
        <div className="card card-pad">
          <p style={{ fontSize: 15, margin: 0 }}>
            We haven’t seen any roofing contracts here in the last year. Try a
            wider area.
          </p>
        </div>
      ) : (
        <>
          <p style={{ ...small, color: "var(--muted)", marginBottom: 12 }}>
            {here.length} buyer{here.length === 1 ? "" : "s"}, those with the
            most roofing contracts first
          </p>
          <div className="card" style={{ overflow: "hidden" }}>
            {shown.map((buyer) => (
              <BuyerRow
                key={buyer.name}
                buyer={buyer}
                profile={profile}
                pack={pack}
              />
            ))}
          </div>
          {here.length > shown.length && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: 14 }}
              onClick={() => setShowAll(true)}
            >
              Show {here.length - shown.length} more
            </button>
          )}
          <p style={{ ...small, color: "var(--muted)", marginTop: 20 }}>
            From official contract notices. Smaller jobs often have no notice,
            so these buyers may buy more roofing than you see here. Prices are
            before VAT where the notice says so.
          </p>
        </>
      )}
    </>
  );
}

function BuyerRow({
  buyer,
  profile,
  pack,
}: {
  buyer: LocalBuyer;
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const [writing, setWriting] = useState(false);
  const [allJobs, setAllJobs] = useState(false);
  const jobs = allJobs ? buyer.jobs : buyer.jobs.slice(0, FIRST_JOBS);
  return (
    <section
      style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "flex-start",
        }}
      >
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <h2
            style={{
              fontSize: 16,
              fontWeight: 600,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
            {buyer.name}
          </h2>
          {buyer.place && (
            <p style={{ ...small, color: "var(--muted)" }}>{buyer.place}</p>
          )}
          <p style={{ ...small, color: "var(--ink-2)" }}>
            {summary(buyer.jobs)}
          </p>
        </div>
        <button
          type="button"
          className="btn primary sm"
          aria-expanded={writing}
          aria-label={`Introduce yourself to ${buyer.name}`}
          onClick={() => setWriting((w) => !w)}
        >
          {writing ? "Close letter" : "Introduce yourself"}
        </button>
      </div>

      {writing && <Letter buyer={buyer} profile={profile} pack={pack} />}

      <details style={{ marginTop: 8 }}>
        <summary
          style={{ cursor: "pointer", fontSize: 14, color: "var(--accent)" }}
        >
          What they bought and who won
        </summary>
        <ul style={{ listStyle: "none", padding: 0, margin: "4px 0 0" }}>
          {jobs.map((job) => (
            <Job key={job.id} job={job} />
          ))}
        </ul>
        {buyer.jobs.length > jobs.length && (
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setAllJobs(true)}
          >
            Show {buyer.jobs.length - jobs.length} more
          </button>
        )}
      </details>
    </section>
  );
}

function Job({ job }: { job: BoughtJob }) {
  const others = job.winners.length - 2;
  return (
    <li style={{ padding: "10px 0", overflowWrap: "anywhere" }}>
      <span style={{ fontSize: 15 }}>
        {job.noticeUrl ? (
          <a
            href={job.noticeUrl}
            target="_blank"
            rel="noreferrer"
            style={{ color: "var(--accent)" }}
          >
            {job.title} ↗
          </a>
        ) : (
          job.title
        )}
      </span>
      <p style={{ ...small, color: "var(--ink-2)" }}>
        {[
          month(job.published),
          job.value && money(job.value),
          job.winners.length > 0 &&
            `won by ${job.winners.slice(0, 2).join(", ")}${others > 0 ? ` and ${others} more` : ""}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {(job.howBought || job.runsUntil) && (
        <p style={{ ...small, color: "var(--muted)" }}>
          {[
            job.howBought && `${HOW[job.howBought]}.`,
            job.runsUntil &&
              `Runs until ${month(job.runsUntil)}, so it may come up again.`,
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
    </li>
  );
}

function Letter({
  buyer,
  profile,
  pack,
}: {
  buyer: LocalBuyer;
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const [letter] = useState(() => writeIntroduction(buyer, profile, pack));
  const [text, setText] = useState(letter.body);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const notice = buyer.jobs.find((j) => j.noticeUrl)?.noticeUrl;

  async function copy() {
    setCopied(
      await navigator.clipboard.writeText(text).then(
        () => "yes" as const,
        () => "failed" as const,
      ),
    );
  }

  return (
    <div style={{ marginTop: 14 }}>
      {letter.missing.length > 0 && (
        <p style={{ ...small, marginBottom: 8 }}>
          Add {letter.missing.join(" and ")} to make this stronger:{" "}
          <Link
            href={
              letter.missing[0] === "past jobs"
                ? "/supplier-lists?tab=paperwork#jobs"
                : "/profile"
            }
            style={{ color: "var(--accent)" }}
          >
            add details
          </Link>
          .
        </p>
      )}
      <textarea
        className="textarea"
        aria-label={`Letter to ${buyer.name}`}
        value={text}
        rows={16}
        onChange={(e) => {
          setText(e.target.value);
          setCopied(null);
        }}
        style={{ width: "100%", fontSize: 15, lineHeight: 1.6 }}
      />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <a
          className="btn primary"
          href={`mailto:?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`}
        >
          Open in your email
        </a>
        <button type="button" className="btn" onClick={() => void copy()}>
          Copy
        </button>
        <span role="status" style={{ ...small, alignSelf: "center" }}>
          {copied === "yes" && "Copied"}
          {copied === "failed" && "Couldn’t copy. Select the text instead."}
        </span>
      </div>
      <p style={{ ...small, color: "var(--muted)", marginTop: 10 }}>
        <strong>Where to send it:</strong>{" "}
        {notice ? (
          <>
            <a
              href={notice}
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--accent)" }}
            >
              their latest notice ↗
            </a>{" "}
            usually gives a contact for the buying team.
          </>
        ) : (
          "look for “procurement” or “doing business with us” on their website."
        )}{" "}
        Fill in anything in [brackets] first.
      </p>
      {buyer.scottish && (
        <p style={{ ...small, color: "var(--muted)" }}>
          <strong>In Scotland:</strong> buyers also ask for quotes through{" "}
          <a
            href="https://www.publiccontractsscotland.gov.uk/"
            target="_blank"
            rel="noreferrer"
            style={{ color: "var(--accent)" }}
          >
            Public Contracts Scotland ↗
          </a>
          . Register free and switch on your Supplier Finder profile so they can
          find you.
        </p>
      )}
    </div>
  );
}
