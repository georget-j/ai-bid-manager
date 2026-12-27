import type { ReviewRequestRow, RoutingConfig } from "./routing";
import { reviewMessage } from "./email-alerts/messages";
import { emailSettings, sendEmail } from "./email-alerts/send";
import { emailTokenFor } from "./reviewers";

const TOPIC_LABEL: Record<string, string> = {
  security_compliance: "Security & Compliance",
  legal: "Legal",
  pricing: "Pricing",
  technical: "Technical",
  commercial: "Commercial",
  implementation: "Implementation",
  support: "Support",
  general: "General",
};

function confidenceLabel(score: number | null): string {
  if (!score) return "Unknown";
  if (score >= 0.75) return `🟢 High (${Math.round(score * 100)}%)`;
  if (score >= 0.6) return `🟡 Medium (${Math.round(score * 100)}%)`;
  return `🔴 Low (${Math.round(score * 100)}%)`;
}

// ── Email ─────────────────────────────────────────────────────────────────────

async function sendEmailNotification(params: {
  orgId: string | null;
  reviewRequest: ReviewRequestRow;
  questionText: string;
  executiveSummary: string;
  rfpTitle: string;
}): Promise<void> {
  const { orgId, reviewRequest, questionText, executiveSummary, rfpTitle } =
    params;
  const settings = emailSettings();
  if (!settings) return;
  const token = await emailTokenFor(orgId, reviewRequest.assigned_to);
  if (!token) return;

  await sendEmail(
    settings,
    reviewRequest.assigned_to,
    reviewMessage({
      subject: `Please check an answer: ${rfpTitle}`,
      heading: "Please check an answer",
      parts: [
        ["For", rfpTitle],
        ["Question", questionText],
        ["Draft answer", executiveSummary],
      ],
      // They sign in as usual. A link that did it for them would let in anyone the
      // email was passed on to.
      link: `${settings.appUrl}/review/${reviewRequest.id}`,
      linkLabel: "Check the answer",
      appUrl: settings.appUrl,
      token,
    }),
    { token },
  );
}

// ── Slack ─────────────────────────────────────────────────────────────────────

async function sendSlackNotification(params: {
  reviewRequest: ReviewRequestRow;
  webhookUrl: string;
  questionText: string;
  rfpTitle: string;
  reviewLink: string;
}): Promise<void> {
  const { reviewRequest, webhookUrl, questionText, rfpTitle, reviewLink } =
    params;
  const conf = confidenceLabel(reviewRequest.confidence_score);
  const topic = TOPIC_LABEL[reviewRequest.topic] ?? reviewRequest.topic;

  const payload = {
    text: `RFP review needed: ${topic} — ${rfpTitle}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*RFP review needed: ${topic}*\n_${rfpTitle}_`,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Question*\n${questionText.slice(0, 300)}${questionText.length > 300 ? "…" : ""}`,
        },
      },
      {
        type: "context",
        elements: [
          { type: "mrkdwn", text: `Confidence: ${conf}` },
          { type: "mrkdwn", text: `Risk: ${reviewRequest.risk_level}` },
        ],
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Review & Approve →" },
            url: reviewLink,
            style: "primary",
          },
        ],
      },
    ],
  };

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    console.error("[notifications] Slack webhook failed:", res.status);
  }
}

export async function sendSlackTestNotification(
  webhookUrl: string,
): Promise<void> {
  const payload = {
    text: "RFP Agent — test notification",
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "*RFP Agent test notification* ✅\nYour Slack integration is working correctly.",
        },
      },
    ],
  };
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Slack returned ${res.status}`);
}

// ── Orchestrator ──────────────────────────────────────────────────────────────

export async function dispatchReviewNotification(params: {
  /** The firm whose answer it is. */
  orgId: string | null;
  reviewRequest: ReviewRequestRow;
  routingConfig: RoutingConfig;
  questionText: string;
  executiveSummary: string;
  rfpTitle: string;
}): Promise<void> {
  if (process.env.DEMO_MODE === "true") {
    console.log(
      "[notifications] DEMO_MODE=true — skipping review notification",
    );
    return;
  }

  const {
    orgId,
    reviewRequest,
    routingConfig,
    questionText,
    executiveSummary,
    rfpTitle,
  } = params;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  const reviewLink = `${appUrl}/review/${reviewRequest.id}`;

  const channel = routingConfig.preferred_channel;

  const emailPromise =
    (channel === "email" || channel === "both") && reviewRequest.assigned_to
      ? sendEmailNotification({
          orgId,
          reviewRequest,
          questionText,
          executiveSummary,
          rfpTitle,
        }).catch((err) => console.error("[notifications] email error:", err))
      : Promise.resolve();

  const slackWebhook =
    routingConfig.slack_webhook_url ?? process.env.SLACK_WEBHOOK_URL_DEFAULT;
  const slackPromise =
    (channel === "slack" || channel === "both") && slackWebhook
      ? sendSlackNotification({
          reviewRequest,
          webhookUrl: slackWebhook,
          questionText,
          rfpTitle,
          reviewLink,
        }).catch((err) => console.error("[notifications] slack error:", err))
      : Promise.resolve();

  await Promise.all([emailPromise, slackPromise]);
}
