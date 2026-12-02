// The short-link redirect behind the printed newsletter's QR codes
// (invariant 37, migration 0048).
//
// `go.eisenhower.school/<issue code>[/<link key>]` is answered here, BEFORE the
// API's CORS/session/audit middleware (src/index.ts): it is an anonymous GET
// that redirects, with no cookie to read and nothing to audit.
//
// What it may redirect to is the whole safety question, and it is answered by
// construction. Codes are not stored; they are recomputed from the PUBLISHED
// issue (`shortIssueCode(slug)`, `shortLinkKey(href)` — @sd/shared) and matched
// against the links that issue actually carries (`issueLinkHrefs`). The request
// supplies only a code, never a url, so there is no input that can name a
// destination outside the issue — not an open redirect.
//
// Every miss degrades to the issue's own page, or the newsletter archive for an
// unknown issue code: a printed code is permanent paper, and a dead end is
// worse than a detour. Each real follow is TALLIED (never logged): one counter
// row per issue x school-local day x link (migration 0048), bumped in
// `waitUntil` so the redirect never waits on the write. HEAD and a miss on the
// link key count nothing beyond the 'issue' bucket, which bounds the table.

import {
  SHORT_LINK_ORIGIN,
  issueLinkHrefs,
  parseShortPath,
  shortIssueCode,
  shortLinkKey,
} from "@sd/shared";
import type { NewsletterNode } from "@sd/shared";
import type { HonoEnv } from "../env.js";
import { getNewsletterSettings } from "./newsletter.js";
import { schoolDay } from "./newsletterMetrics.js";

type Env = HonoEnv["Bindings"];

export const SHORT_LINK_HOST = new URL(SHORT_LINK_ORIGIN).host;

interface PublishedIssue {
  id: string;
  slug: string;
}

export interface ShortResolution {
  /** Where to send the reader. */
  location: string;
  /** The issue to tally against, or null when nothing should be counted. */
  issueId: string | null;
  /** 'issue' or a link key. */
  linkKey: string;
}

/** Resolve a short path to a destination. Pure over the database: it writes
 *  nothing (the caller tallies), so tests can drive it directly. */
export async function resolveShortLink(env: Env, pathname: string): Promise<ShortResolution> {
  const parsed = parseShortPath(pathname);
  const archive: ShortResolution = { location: env.NEWSLETTER_URL, issueId: null, linkKey: "issue" };
  if (!parsed) return archive;

  // Published only, in SQL (invariant 10): a draft's code resolves nothing.
  // The table is a few dozen rows, so matching on the derived code in memory is
  // cheaper than storing one. A (vanishingly unlikely) collision resolves to
  // the earlier-published issue, deterministically.
  const issues = await env.DB.prepare(
    "SELECT id, slug FROM newsletter_issue WHERE published_at IS NOT NULL ORDER BY published_at, id",
  ).all<PublishedIssue>();
  const issue = (issues.results ?? []).find((i) => shortIssueCode(i.slug) === parsed.code);
  if (!issue) return archive;

  const page: ShortResolution = {
    location: `${env.NEWSLETTER_URL}/n/${encodeURIComponent(issue.slug)}`,
    issueId: issue.id,
    linkKey: "issue",
  };
  if (!parsed.key) return page;

  const row = await env.DB.prepare("SELECT content_json FROM newsletter_issue WHERE id = ?")
    .bind(issue.id)
    .first<{ content_json: string }>();
  if (!row) return page;
  let doc: NewsletterNode;
  try {
    doc = JSON.parse(row.content_json) as NewsletterNode;
  } catch {
    return page;
  }
  const settings = await getNewsletterSettings(env);
  const matches = issueLinkHrefs(doc, settings.footerHtml).filter((h) => shortLinkKey(h) === parsed.key);
  // Zero matches: the link was edited out since the sheet was printed. Two:
  // a key collision inside one issue. Neither may guess — the issue page is
  // where the reader can find the thing themselves.
  if (matches.length !== 1) return page;
  return { location: matches[0]!, issueId: issue.id, linkKey: parsed.key };
}

/** Bump one tally row. Never throws: a counter that could turn a redirect into
 *  a 500 would be worse than no counter. */
export async function recordShortScan(env: Env, issueId: string, linkKey: string): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO newsletter_short_scan (issue_id, day, link_key, scans) VALUES (?,?,?,1)
       ON CONFLICT (issue_id, day, link_key) DO UPDATE SET scans = scans + 1`,
    )
      .bind(issueId, schoolDay(env), linkKey)
      .run();
  } catch (err: unknown) {
    console.error(`[newsletter] short-link tally failed: ${String(err)}`);
  }
}

/** The whole short-host handler: GET/HEAD only, 302 (never cached, so an edited
 *  issue is followed and every scan reaches the tally), `noindex`. */
export async function handleShortLink(
  env: Env,
  request: Request,
  waitUntil: (p: Promise<unknown>) => void,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const { location, issueId, linkKey } = await resolveShortLink(env, new URL(request.url).pathname);
  // HEAD is a mail scanner or link checker, not a reader.
  if (issueId && request.method === "GET") waitUntil(recordShortScan(env, issueId, linkKey));
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
