// slack@sitemail.eisenhower.school: mail posted to a Slack channel.
//
// A second webhook, not SLACK_WEBHOOK_URL: that one carries the curated audit
// lines (invariant 22) to a different channel. What crosses here is the whole
// message, by design — the sender wrote to the address that goes to Slack, and
// /privacy says so. Nothing from the directory is read or added.
//
// Every part is sender-controlled, so every part is escaped: unescaped mrkdwn
// would let a stranger ping <!channel> or disguise a link.

import PostalMime from "postal-mime";
import type { Env } from "../env.js";
import { authFailed } from "./lostFoundEmail.js";

export const SLACK_ALIAS = "slack";
const MAX_BODY = 3000;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Legal footers cut from the post. Matched word for word, but across any
 *  line wrapping or reply quoting, and every time one repeats in a thread. */
const FOOTERS = [
  "This electronic mail transmission may contain private or confidential data and is intended only for the person named. If you are not the intended recipient, you are notified that disclosing, copying, distributing, or taking any action in reliance on the contents of this information is strictly prohibited. If you received this message in error, please notify the sender, and delete it. Hopkins Public Schools reserves the right to monitor and review, without further consent, any messages created, sent, or received on its electronic mail system.",
].map((footer) => {
  const words = footer.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // Gaps may hold whitespace, ">" quote marks and "*" bold marks.
  return new RegExp(`[>* \\t]*${words.join("[\\s>*]+")}\\**`, "gi");
});

const stripFooters = (body: string) => FOOTERS.reduce((s, re) => s.replace(re, ""), body);

/** Plain text of an HTML-only message. Output is escaped afterwards, so this
 *  only has to be readable, not a sanitizer. */
const textOfHtml = (html: string) =>
  html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

export function slackTextOf(mail: {
  from: string;
  subject: string;
  text?: string;
  html?: string;
  attachments: string[];
}): string {
  const raw = mail.text?.trim() ? mail.text : textOfHtml(mail.html ?? "");
  const body = stripFooters(raw.replace(/\r\n/g, "\n"))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const shown = body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n… (cut off)` : body;
  const lines = [
    `*${esc(mail.subject.trim().slice(0, 200) || "(no subject)")}*`,
    `From: ${esc(mail.from.slice(0, 200))}`,
    "",
    esc(shown || "(no text)"),
  ];
  if (mail.attachments.length) {
    const names = mail.attachments.slice(0, 10).join(", ").slice(0, 500);
    lines.push("", `Attachments (not posted): ${esc(names)}`);
  }
  return lines.join("\n");
}

/** A message that can't be posted is refused at SMTP time, so the sender
 *  learns it rather than assuming it arrived. */
export async function emailToSlack(message: ForwardableEmailMessage, env: Env): Promise<void> {
  if (authFailed(message.headers.get("authentication-results"))) {
    message.setReject("Message failed authentication.");
    return;
  }
  const url = env.SLACK_EMAIL_WEBHOOK_URL;
  if (!url) {
    console.warn("[slack-email] SLACK_EMAIL_WEBHOOK_URL is not set");
    message.setReject("This address is not accepting mail yet.");
    return;
  }
  try {
    const mail = await PostalMime.parse(await new Response(message.raw).arrayBuffer());
    const text = slackTextOf({
      from: mail.from?.address
        ? `${mail.from.name ?? ""} <${mail.from.address}>`.trim()
        : message.from,
      subject: mail.subject ?? "",
      text: mail.text,
      html: mail.html,
      attachments: (mail.attachments ?? []).map((a) => a.filename || "unnamed"),
    });
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, unfurl_links: false, unfurl_media: false }),
    });
    if (!res.ok) throw new Error(`Slack answered ${res.status}`);
  } catch (err) {
    // Never log the url or the message.
    console.error(`[slack-email] ${err instanceof Error ? err.name : "failed"}`);
    message.setReject("The message could not be delivered.");
  }
}
