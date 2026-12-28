"use client";

import { shortPounds } from "@/lib/money";
import { useMemo, useState } from "react";
import Link from "next/link";
import { UK_REGIONS } from "@/app/profile/form-state";
import { winsIn, type BuilderWin } from "@/lib/builders";
import { comingUpIn, type ComingJob } from "@/lib/coming-up";
import { writeIntroduction, type LetterAbout } from "@/lib/introduction";
import { buyersIn, type BoughtJob, type LocalBuyer } from "@/lib/buyers-near";
import { wayIn } from "@/lib/how-to-get-invited";
import { fundedIn, type FundedBuilding } from "@/lib/repair-grants/funded";
import { FUNDERS } from "@/lib/repair-grants/funders";
import type {
  HowBought,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import type { SupplierPack } from "@/lib/supplier-pack/types";

const FIRST = 10;
const FIRST_COMING = 3;
const FIRST_FUNDED = 3;
const FIRST_WINS = 3;
const FIRST_JOBS = 5;
/** Its terms don't let us copy the list, so we send people to it. */
const HISTORIC_ENGLAND_LIST =
  "https://historicengland.org.uk/advice/grants/what-we-fund/places-of-worship-renewal-fund/projects-2026/";
const MINE = "mine";
const ANYWHERE = "anywhere";

const HOW: Record<HowBought, string> = {
  advertised: "Advertised to everyone",
  invited: "Only firms the buyer asked could price it",
  list: "From a list of approved firms",
  direct: "Went straight to one firm",
};

const heading = { fontSize: 18, fontWeight: 600, margin: "0 0 2px" } as const;
const small = { fontSize: 14, lineHeight: 1.6, margin: "2px 0 0" } as const;

function month(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });
}

/** "Due to open in Jan 2027. Work starts Apr 2027." */
function comingWhen(job: ComingJob): string {
  if (job.lastEnds) {
    return `${job.heldBy.length} firms have contracts that end between ${month(job.ends!)} and ${month(job.lastEnds)}, so new ones may be advertised before then.`;
  }
  if (job.kind === "ending") {
    const by = job.heldBy.length === 1 ? ` with ${job.heldBy[0]}` : "";
    return `The contract${by} ends in ${month(job.ends!)}, so a new one may be advertised before then.`;
  }
  const opens = !job.opens
    ? `Announced in ${month(job.published)}.`
    : Date.parse(job.opens) > Date.now()
      ? `Due to open in ${month(job.opens)}.`
      : `Was due to open in ${month(job.opens)}, but we haven’t seen it open yet.`;
  return job.starts
    ? `${opens} Work due to start in ${month(job.starts)}.`
    : opens;
}

/** "4 roofing contracts, £35k to £350k. 3 weren’t advertised." */
function summary(jobs: BoughtJob[]): string {
  const count = `${jobs.length} roofing contract${jobs.length === 1 ? "" : "s"}`;
  const values = jobs.flatMap((j) => j.value ?? []).sort((a, b) => a - b);
  const [low, high] = [values[0], values.at(-1)].map(
    (v) => v && shortPounds(v),
  );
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
  coming,
  wins,
  funded,
  profile,
  pack,
}: {
  buyers: LocalBuyer[];
  coming: ComingJob[];
  wins: BuilderWin[];
  funded: FundedBuilding[];
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const mine = useMemo(() => profile?.regions ?? [], [profile]);
  const [area, setArea] = useState(mine.length > 0 ? MINE : ANYWHERE);
  const [showAll, setShowAll] = useState(false);
  const [allComing, setAllComing] = useState(false);
  const [allFunded, setAllFunded] = useState(false);
  const [allWins, setAllWins] = useState(false);
  const [here, comingHere, winsHere, fundedHere] = useMemo(() => {
    const wanted = area === MINE ? mine : area === ANYWHERE ? [] : [area];
    return [
      buyersIn(buyers, wanted),
      comingUpIn(coming, wanted),
      winsIn(wins, wanted),
      fundedIn(funded, wanted),
    ];
  }, [buyers, coming, wins, funded, area, mine]);
  const shown = showAll ? here : here.slice(0, FIRST);
  const shownComing = allComing
    ? comingHere
    : comingHere.slice(0, FIRST_COMING);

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
        Show work in
        <select
          className="input"
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setShowAll(false);
            setAllComing(false);
            setAllFunded(false);
            setAllWins(false);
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

      <h2 style={heading}>Coming up</h2>
      <p style={{ ...small, color: "var(--muted)", marginBottom: 12 }}>
        {comingHere.length === 0
          ? "We haven’t seen any roofing jobs announced here. Try a wider area."
          : "Jobs announced but not open yet, and roofing contracts about to end"}
      </p>
      {comingHere.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          {shownComing.map((job) => (
            <ComingRow key={job.id} job={job} profile={profile} pack={pack} />
          ))}
        </div>
      )}
      {comingHere.length > shownComing.length && (
        <button
          type="button"
          className="btn"
          style={{ marginTop: 14 }}
          onClick={() => setAllComing(true)}
        >
          Show {comingHere.length - shownComing.length} more
        </button>
      )}

      {winsHere.length > 0 && (
        <>
          <h2 style={{ ...heading, marginTop: 32 }}>
            Builders who just won work
          </h2>
          <p style={{ ...small, color: "var(--muted)", marginBottom: 12 }}>
            They won a building job in the last 90 days and may need a roofer
            for it. Some will already have one, so ask soon.
          </p>
          <div className="card" style={{ overflow: "hidden" }}>
            {(allWins ? winsHere : winsHere.slice(0, FIRST_WINS)).map((win) => (
              <WinRow key={win.id} win={win} profile={profile} pack={pack} />
            ))}
          </div>
          {!allWins && winsHere.length > FIRST_WINS && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: 14 }}
              onClick={() => setAllWins(true)}
            >
              Show {winsHere.length - FIRST_WINS} more
            </button>
          )}
        </>
      )}

      {fundedHere.length > 0 && (
        <>
          <h2 style={{ ...heading, marginTop: 32 }}>Given repair money</h2>
          <p style={{ ...small, color: "var(--muted)", marginBottom: 12 }}>
            Buildings with a grant for work that includes the roof. Some will
            already have a roofer, so ask soon.
          </p>
          <div className="card" style={{ overflow: "hidden" }}>
            {(allFunded ? fundedHere : fundedHere.slice(0, FIRST_FUNDED)).map(
              (grant) => (
                <FundedRow
                  key={grant.id}
                  grant={grant}
                  profile={profile}
                  pack={pack}
                />
              ),
            )}
          </div>
          {!allFunded && fundedHere.length > FIRST_FUNDED && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: 14 }}
              onClick={() => setAllFunded(true)}
            >
              Show {fundedHere.length - FIRST_FUNDED} more
            </button>
          )}
          <p style={{ ...small, color: "var(--muted)", marginTop: 14 }}>
            More churches in England:{" "}
            <a
              href={HISTORIC_ENGLAND_LIST}
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--accent)" }}
            >
              see Historic England’s list ↗
            </a>
            .
            <br />
            Contains public sector information licensed under the Open
            Government Licence v3.0.
          </p>
        </>
      )}

      <h2 style={{ ...heading, marginTop: 32 }}>Buyers</h2>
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
            {here.length} buyer{here.length === 1 ? "" : "s"} who paid for
            roofing in the last year, those with the most contracts first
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
          <h3
            style={{
              fontSize: 16,
              fontWeight: 600,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
            {buyer.name}
          </h3>
          {buyer.place && (
            <p style={{ ...small, color: "var(--muted)" }}>{buyer.place}</p>
          )}
          <p style={{ ...small, color: "var(--ink-2)" }}>
            {summary(buyer.jobs)}
          </p>
          <GetInvited buyer={buyer.name} />
        </div>
        <button
          type="button"
          className="btn sm"
          aria-expanded={writing}
          aria-label={`Introduce yourself to ${buyer.name}`}
          onClick={() => setWriting((w) => !w)}
        >
          {writing ? "Close letter" : "Introduce yourself"}
        </button>
      </div>

      {writing && (
        <Letter
          to={buyer.name}
          about={buyer}
          notice={buyer.jobs.find((j) => j.noticeUrl)?.noticeUrl}
          scottish={buyer.scottish}
          profile={profile}
          pack={pack}
        />
      )}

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

function ComingRow({
  job,
  profile,
  pack,
}: {
  job: ComingJob;
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const [writing, setWriting] = useState(false);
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
          <h3
            style={{
              fontSize: 16,
              fontWeight: 600,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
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
          </h3>
          <p style={{ ...small, color: "var(--muted)" }}>
            {[job.buyer, job.place, job.value && shortPounds(job.value)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p style={{ ...small, color: "var(--ink-2)" }}>
            {job.wider && "Roofing is one part of this. "}
            {comingWhen(job)}
          </p>
          <GetInvited buyer={job.buyer} />
        </div>
        <button
          type="button"
          className="btn sm"
          aria-expanded={writing}
          aria-label={`Introduce yourself to ${job.buyer} about ${job.title}`}
          onClick={() => setWriting((w) => !w)}
        >
          {writing ? "Close letter" : "Introduce yourself"}
        </button>
      </div>
      {writing && (
        <Letter
          to={job.buyer}
          about={job}
          notice={job.lastEnds ? null : job.noticeUrl}
          scottish={job.scottish}
          profile={profile}
          pack={pack}
        />
      )}
    </section>
  );
}

/** Shown where the buyer's own site says how it picks firms. */
function GetInvited({ buyer }: { buyer: string }) {
  const way = wayIn(buyer);
  if (!way) return null;
  return (
    <p style={{ ...small, color: "var(--ink-2)" }}>
      <strong>How to get asked:</strong> {way.text}{" "}
      <a
        href={way.url}
        target="_blank"
        rel="noreferrer"
        style={{ color: "var(--accent)" }}
      >
        {way.linkText} ↗
      </a>
    </p>
  );
}

function WinRow({
  win,
  profile,
  pack,
}: {
  win: BuilderWin;
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const [writing, setWriting] = useState(false);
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
          <h3
            style={{
              fontSize: 16,
              fontWeight: 600,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
            {win.builder}
          </h3>
          <p style={{ ...small, color: "var(--ink-2)" }}>
            Won{" "}
            {win.noticeUrl ? (
              <a
                href={win.noticeUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: "var(--accent)" }}
              >
                {win.title} ↗
              </a>
            ) : (
              win.title
            )}
          </p>
          <p style={{ ...small, color: "var(--muted)" }}>
            {[
              win.buyer,
              win.place,
              shortPounds(win.value),
              month(win.published),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {win.namesRoof && (
            <p style={{ ...small, color: "var(--ink-2)" }}>
              The notice mentions the roof.
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn sm"
          aria-expanded={writing}
          aria-label={`Introduce yourself to ${win.builder}`}
          onClick={() => setWriting((w) => !w)}
        >
          {writing ? "Close letter" : "Introduce yourself"}
        </button>
      </div>
      {writing && (
        <Letter
          to={win.builder}
          about={win}
          notice={null}
          whoToAsk="look for “supply chain” or “subcontractors” on the builder’s website, or ring and ask for the buyer or estimator."
          scottish={false}
          profile={profile}
          pack={pack}
        />
      )}
    </section>
  );
}

function FundedRow({
  grant,
  profile,
  pack,
}: {
  grant: FundedBuilding;
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const [writing, setWriting] = useState(false);
  const funder = FUNDERS[grant.list_name];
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
          <h3
            style={{
              fontSize: 16,
              fontWeight: 600,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
            {grant.project}
          </h3>
          <p style={{ ...small, color: "var(--muted)" }}>
            {[grant.recipient, grant.council ?? grant.region]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p style={{ ...small, color: "var(--ink-2)" }}>
            {grant.amount
              ? `Given ${shortPounds(grant.amount)}`
              : "Given a grant"}{" "}
            by{" "}
            <a
              href={funder.url}
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--accent)" }}
            >
              {funder.name} ↗
            </a>{" "}
            in {month(grant.awarded_on)}.
          </p>
          {grant.roof_work && (
            <p style={{ ...small, color: "var(--ink-2)" }}>
              “{grant.roof_work}”
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn sm"
          aria-expanded={writing}
          aria-label={`Introduce yourself to ${grant.recipient}`}
          onClick={() => setWriting((w) => !w)}
        >
          {writing ? "Close letter" : "Introduce yourself"}
        </button>
      </div>
      {writing && (
        <Letter
          to={grant.recipient}
          about={grant}
          notice={null}
          whoToAsk={
            grant.building === "school"
              ? "look for the school business manager on the school’s website."
              : grant.building === "church"
                ? "look for the churchwarden or office on the church’s website or page."
                : "look for the person running the project on their website."
          }
          scottish={false}
          profile={profile}
          pack={pack}
        />
      )}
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
          job.value && shortPounds(job.value),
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
  to,
  about,
  notice,
  whoToAsk = "look for “procurement” or “doing business with us” on their website.",
  scottish,
  profile,
  pack,
}: {
  to: string;
  about: LetterAbout;
  notice: string | null | undefined;
  /** Where to look for a contact when there is no notice. */
  whoToAsk?: string;
  scottish: boolean;
  profile: OrganisationProfileRow | null;
  pack: SupplierPack;
}) {
  const [letter] = useState(() => writeIntroduction(about, profile, pack));
  const [text, setText] = useState(letter.body);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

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
        aria-label={`Letter to ${to}`}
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
              their notice ↗
            </a>{" "}
            usually gives a contact for the buying team.
          </>
        ) : (
          whoToAsk
        )}{" "}
        Fill in anything in [brackets] first.
      </p>
      {scottish && (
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
