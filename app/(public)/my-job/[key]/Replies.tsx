"use client";

import {
  coverProblem,
  PRICE_PARTS,
  type Offer,
  type OfferFirm,
} from "@/lib/posted-jobs";
import { money, parsePence, VAT_CHOICES } from "@/lib/quote";
import { useChange } from "./use-change";

export interface Reply {
  id: string;
  firm: OfferFirm;
  shared: boolean;
  chosen: boolean;
  wantsVisit: boolean;
  message: string;
  contact: { name: string; phone: string; email: string };
  /** Null when the firm wants to look first, or prices aren't open yet. */
  price:
    | (Pick<Offer, "parts" | "vat" | "not_included" | "start" | "guarantee"> & {
        net: number;
        total: number;
      })
    | null;
}

const vatNote = (price: NonNullable<Reply["price"]>) =>
  price.total > price.net
    ? `Includes ${money(price.total - price.net)} VAT`
    : (VAT_CHOICES.find((v) => v.value === price.vat)?.label.replace(
        "We're not",
        "The firm isn't",
      ) ?? "");

/** Every reply, with the same lines in the same order so they can be compared. */
export function Replies({
  jobKey,
  replies,
  cover,
  today,
  live,
  canChoose,
}: {
  jobKey: string;
  replies: Reply[];
  /** The cover the customer asked for, in pounds. */
  cover: number;
  today: string;
  live: boolean;
  canChoose: boolean;
}) {
  const { busy, error, change } = useChange(jobKey);
  if (replies.length === 0) return null;
  // Cheapest first, then firms that want to look first.
  const sorted = [...replies].sort(
    (a, b) =>
      Number(b.chosen) - Number(a.chosen) ||
      (a.price?.total ?? Infinity) - (b.price?.total ?? Infinity) ||
      0,
  );
  /** Priced by someone, so a firm that left it out is worth asking about. */
  const priced = new Set(
    PRICE_PARTS.filter((p) =>
      replies.some((r) => parsePence(r.price?.parts[p.key] ?? "")),
    ).map((p) => p.key),
  );

  return (
    <section style={{ marginBottom: 20 }}>
      <h2 className="section-title">
        {replies.length === 1 ? "1 reply" : `${replies.length} replies`}
      </h2>
      <p style={{ color: "var(--ink-2)", marginBottom: 14 }}>
        We check jobs, not roofers. What a firm says about itself is its own
        word, so ask for its insurance certificate before work starts.
      </p>
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      <div className="replies">
        {sorted.map((reply) => {
          const { firm, price } = reply;
          const short = coverProblem(firm, cover, today);
          return (
            <article key={reply.id} className="card card-pad">
              <h3 style={{ fontSize: 19 }}>{firm.name}</h3>
              {reply.chosen && (
                <p style={{ color: "var(--success)", fontWeight: 600 }}>
                  You chose this firm
                </p>
              )}
              {price ? (
                <>
                  <p
                    style={{ margin: "8px 0 0", fontSize: 26, fontWeight: 700 }}
                  >
                    {money(price.total)}
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    {vatNote(price)}
                  </p>
                  <dl className="reply-facts">
                    {PRICE_PARTS.filter((p) => priced.has(p.key)).map((p) => {
                      const pence = parsePence(price.parts[p.key]);
                      return (
                        <div key={p.key}>
                          <dt>{p.label}</dt>
                          <dd className={pence ? undefined : "ask"}>
                            {pence ? money(pence) : "No price: ask why"}
                          </dd>
                        </div>
                      );
                    })}
                    <div>
                      <dt>Not included</dt>
                      <dd>{price.not_included}</dd>
                    </div>
                    <div>
                      <dt>Could start</dt>
                      <dd>{price.start}</dd>
                    </div>
                    <div>
                      <dt>Guarantee</dt>
                      <dd className={price.guarantee ? undefined : "ask"}>
                        {price.guarantee || "None given: ask"}
                      </dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p style={{ margin: "8px 0", fontWeight: 600 }}>
                  {reply.wantsVisit
                    ? "Wants to see it before giving a price"
                    : "Has sent a price"}
                </p>
              )}
              <dl className="reply-facts">
                <div>
                  <dt>Public liability cover</dt>
                  <dd className={short ? "ask" : undefined}>
                    {firm.cover &&
                      `£${firm.cover.amount.toLocaleString("en-GB")}`}
                    {firm.cover && short && ". "}
                    {short}
                    {!firm.cover && !short && "Not given"}
                  </dd>
                </div>
                {firm.accreditations.length > 0 && (
                  <div>
                    <dt>Says it holds</dt>
                    <dd>{firm.accreditations.join(", ")}</dd>
                  </div>
                )}
                {firm.past_jobs.length > 0 && (
                  <div>
                    <dt>Past jobs</dt>
                    <dd>
                      {firm.past_jobs.map((j, i) => (
                        <div key={i}>
                          {[j.work, j.finished].filter(Boolean).join(", ")}
                        </div>
                      ))}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Contact</dt>
                  <dd>
                    {reply.contact.name}
                    <br />
                    <a
                      href={`tel:${reply.contact.phone.replace(/[^\d+]/g, "")}`}
                    >
                      {reply.contact.phone}
                    </a>
                    <br />
                    <a href={`mailto:${reply.contact.email}`}>
                      {reply.contact.email}
                    </a>
                  </dd>
                </div>
              </dl>
              {firm.company_number && (
                <p style={{ margin: "0 0 12px", fontSize: 15 }}>
                  <a
                    href={`https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(firm.company_number)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "var(--accent)" }}
                  >
                    Look it up on Companies House
                  </a>
                </p>
              )}
              {reply.message && (
                <p
                  style={{
                    whiteSpace: "pre-wrap",
                    color: "var(--ink-2)",
                    marginBottom: 14,
                  }}
                >
                  {reply.message}
                </p>
              )}
              {live && (
                <div
                  className="no-print"
                  style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
                >
                  {reply.shared ? (
                    <span style={{ alignSelf: "center" }}>
                      ✓ Has your details
                    </span>
                  ) : (
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        change({ action: "share", offer: reply.id })
                      }
                    >
                      Share my details
                    </button>
                  )}
                  {canChoose && price && (
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            `Choose ${firm.name}? They'll get your details, and the job closes for everyone else.`,
                          )
                        )
                          void change({ action: "choose", offer: reply.id });
                      }}
                    >
                      Choose this firm
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
