// Every email we send, starting with "is this you?" and the morning list. Email apps ignore
// stylesheets, so styles are inline and the layout is a table.

import { jobDaysLeft } from "@/lib/dates";
import { escapeHtml } from "@/lib/html";
import { PRODUCT_NAME } from "@/lib/product";
import { placeLabel } from "@/lib/procurement/places";
import type { AlertTender } from "./new-tenders";

export interface Message {
  subject: string;
  html: string;
  text: string;
}

const MAX_LISTED = 10;
// Our own typeface can't be relied on in an email.
const FONT =
  "Archivo,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
// The tokens in app/globals.css, which emails can't read. See docs/BRAND.md.
const LEAD = "#f2f5f7";
const LINE = "#dbe2e8";
const SLATE = "#1c2935";
const MUTED = "#566573";
const SKY = "#245a7e";
const CLAY = "#c7431c";

export function managePath(token: string): string {
  return `/email-alerts/${token}`;
}

function stopLink(appUrl: string, token: string): string {
  return `<a href="${escapeHtml(appUrl + managePath(token))}" style="color:${MUTED};">Stop these emails</a>`;
}

function button(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${CLAY};color:#ffffff;font-size:15px;font-weight:600;padding:13px 22px;border-radius:6px;text-decoration:none;">${label}</a>`;
}

function layout(o: {
  appUrl: string;
  preview: string;
  heading: string;
  body: string;
  footer: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(o.heading)}</title></head>
<body style="margin:0;padding:0;background:${LEAD};">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(o.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${LEAD};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;font-family:${FONT};color:${SLATE};">
<tr><td style="padding:0 4px 16px;font-size:18px;font-weight:700;"><img src="${escapeHtml(o.appUrl)}/apple-icon.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:7px;margin-right:10px;"><span style="vertical-align:middle;">${PRODUCT_NAME}</span></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:10px;padding:28px 24px;">
<h1 style="margin:0 0 16px;font-weight:700;font-size:24px;line-height:1.25;">${escapeHtml(o.heading)}</h1>
${o.body}
</td></tr>
<tr><td style="padding:18px 4px 0;font-size:12.5px;line-height:1.6;color:${MUTED};">${o.footer}</td></tr>
</table></td></tr></table>
</body></html>`;
}

export function confirmMessage(o: { appUrl: string; token: string }): Message {
  const link = o.appUrl + managePath(o.token);
  return {
    subject: "Turn on your roofing tender emails",
    html: layout({
      appUrl: o.appUrl,
      preview: "One press and you're set.",
      heading: "Turn on your roofing tender emails",
      body: `<p style="margin:0 0 22px;font-size:15px;line-height:1.6;">Press the button and we'll email you when new roofing tenders come out. One email in the morning, and only on days when there's something new.</p>
${button(link, "Turn on emails")}`,
      footer: `Someone typed this address into ${PRODUCT_NAME}. If it wasn't you, ignore this email and we won't send any more.`,
    }),
    text: `Turn on your roofing tender emails

Open this link and press the button. We'll email you when new roofing tenders come out: one email in the morning, and only on days when there's something new.

${link}

Someone typed this address into ${PRODUCT_NAME}. If it wasn't you, ignore this email and we won't send any more.`,
  };
}

function money(value: AlertTender["value_amount"]): string | null {
  const n = Number(value);
  if (!value || !Number.isFinite(n)) return null;
  return n >= 1_000_000
    ? `£${Number((n / 1_000_000).toFixed(1))} million`
    : `£${Math.round(n).toLocaleString("en-GB")}`;
}

function closes(deadline: string | null, now: Date): string | null {
  if (!deadline) return null;
  const date = new Date(deadline).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    timeZone: "Europe/London",
  });
  const days = jobDaysLeft(deadline, now);
  if (days <= 0) return `Closes today, ${date}`;
  return days <= 7
    ? `Closes in ${days} day${days === 1 ? "" : "s"}, ${date}`
    : `Closes ${date}`;
}

/** Titles come from buyers and can hold line breaks or run to a paragraph. */
function tidyTitle(title: string, max: number): string {
  const t = title.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function newTendersMessage(o: {
  tenders: AlertTender[];
  regions: string[];
  /** Were jobs left out because of what the firm said on My business? */
  tailored: boolean;
  appUrl: string;
  token: string;
  now: Date;
}): Message {
  const count = o.tenders.length;
  const what = count === 1 ? "new roofing tender" : "new roofing tenders";
  const listed = o.tenders.slice(0, MAX_LISTED).map((t) => ({
    title: tidyTitle(t.title, 140),
    buyer: t.buyer_name,
    facts: [
      placeLabel(t) ?? "Place not given",
      money(t.value_amount),
      closes(t.deadline_at, o.now),
      t.local_only ? `Only firms in ${t.local_only}` : null,
    ].filter((f) => f !== null),
    link: `${o.appUrl}/opportunities/${t.id}`,
  }));
  const more = count - listed.length;
  const all = `${o.appUrl}/opportunities`;
  const manage = o.appUrl + managePath(o.token);
  const why = `You asked for new roofing tenders ${
    o.regions.length > 0 ? `in ${o.regions.join(", ")}` : "across the UK"
  }.${o.tailored ? " We leave out jobs that don't match what you told us in My business." : ""}`;

  const rows = listed
    .map(
      (t) =>
        `<div style="padding:16px 0;border-top:1px solid ${LINE};">
<a href="${escapeHtml(t.link)}" style="font-size:16px;line-height:1.4;font-weight:600;color:${SKY};text-decoration:underline;">${escapeHtml(t.title)}</a>
${t.buyer ? `<div style="margin-top:4px;font-size:14px;line-height:1.5;">${escapeHtml(t.buyer)}</div>` : ""}
<div style="margin-top:2px;font-size:14px;line-height:1.5;color:${MUTED};">${t.facts.map(escapeHtml).join(" &middot; ")}</div>
</div>`,
    )
    .join("\n");

  return {
    subject:
      count === 1
        ? `New roofing tender: ${tidyTitle(o.tenders[0].title, 70)}`
        : `${count} ${what}`,
    html: layout({
      appUrl: o.appUrl,
      preview: listed
        .map((t) => t.title)
        .join(", ")
        .slice(0, 140),
      heading: `${count} ${what}`,
      body: `${rows}
<div style="border-top:1px solid ${LINE};padding-top:22px;">${button(all, more > 0 ? `See ${more} more` : "See all open roofing tenders")}</div>`,
      footer: `${escapeHtml(why)}<br>${stopLink(o.appUrl, o.token)}`,
    }),
    text: `${count} ${what}

${listed
  .map((t) =>
    [t.title, t.buyer, t.facts.join(" | "), t.link].filter(Boolean).join("\n"),
  )
  .join("\n\n")}

${more > 0 ? `${more} more` : "All open roofing tenders"}: ${all}

${why}
Stop these emails: ${manage}`,
  };
}

export interface GrantDeadline {
  title: string;
  funder: string | null;
  daysLeft: number;
  link: string;
}

export function grantDeadlinesMessage(o: {
  grants: GrantDeadline[];
  appUrl: string;
  token: string;
}): Message {
  const count = o.grants.length;
  const heading = `${count} grant deadline${count === 1 ? "" : "s"} coming up`;
  const why = "You have started applying for these grants.";
  const listed = o.grants.map((g) => ({
    ...g,
    title: tidyTitle(g.title, 140),
    left:
      g.daysLeft === 0
        ? "Due today"
        : `${g.daysLeft} day${g.daysLeft === 1 ? "" : "s"} left`,
  }));
  const all = `${o.appUrl}/my-applications`;
  return {
    subject: heading,
    html: layout({
      appUrl: o.appUrl,
      preview: listed
        .map((g) => g.title)
        .join(", ")
        .slice(0, 140),
      heading,
      body: `${listed
        .map(
          (g) =>
            `<div style="padding:16px 0;border-top:1px solid ${LINE};">
<a href="${escapeHtml(g.link)}" style="font-size:16px;line-height:1.4;font-weight:600;color:${SKY};text-decoration:underline;">${escapeHtml(g.title)}</a>
${g.funder ? `<div style="margin-top:4px;font-size:14px;line-height:1.5;">${escapeHtml(g.funder)}</div>` : ""}
<div style="margin-top:2px;font-size:14px;line-height:1.5;color:${MUTED};">${g.left}</div>
</div>`,
        )
        .join("\n")}
<div style="border-top:1px solid ${LINE};padding-top:22px;">${button(all, "See your applications")}</div>`,
      footer: `${why}<br>${stopLink(o.appUrl, o.token)}`,
    }),
    text: `${heading}

${listed
  .map((g) => [g.title, g.funder, g.left, g.link].filter(Boolean).join("\n"))
  .join("\n\n")}

Your applications: ${all}

${why}
Stop these emails: ${o.appUrl}${managePath(o.token)}`,
  };
}

/** Asks someone in the firm to look at an answer, or for something it needs. */
export function reviewMessage(o: {
  subject: string;
  heading: string;
  /** Pairs of a label and what it says. Empty ones are left out. */
  parts: [string, string][];
  link: string;
  linkLabel: string;
  appUrl: string;
  token: string;
}): Message {
  const parts = o.parts.filter(([, text]) => text);
  const why = "You are named as the person to ask for your firm.";
  return {
    subject: tidyTitle(o.subject, 140),
    html: layout({
      appUrl: o.appUrl,
      preview: parts[0]?.[1].slice(0, 140) ?? o.heading,
      heading: o.heading,
      body: `${parts
        .map(
          ([label, text]) =>
            `<p style="margin:0 0 18px;font-size:15px;line-height:1.6;"><strong>${escapeHtml(label)}</strong><br>${escapeHtml(text)}</p>`,
        )
        .join("\n")}
${button(o.link, escapeHtml(o.linkLabel))}`,
      footer: `${why}<br>${stopLink(o.appUrl, o.token)}`,
    }),
    text: `${o.heading}

${parts.map(([label, text]) => `${label}\n${text}`).join("\n\n")}

${o.linkLabel}: ${o.link}

${why}
Stop these emails: ${o.appUrl}${managePath(o.token)}`,
  };
}
