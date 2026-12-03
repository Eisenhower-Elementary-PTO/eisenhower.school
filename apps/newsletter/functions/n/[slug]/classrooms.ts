// GET /n/:slug/classrooms?p=… — the classroom print packet, public (invariant 36).
//
// Every copy of a SENT issue, stacked by room with divider sheets, from a link
// an editor shares with whoever does the printing. The room list rides in `p`
// (see `encodePacketLink`): the standing list is editors-only and stays so —
// there is no public read of it — and a link names exactly the packet it
// prints. Same issue gate as /n/:slug (the API route filters
// `published_at IS NOT NULL` in SQL), same renderer, same print dialog.
//
// Never cacheable and never indexed: the URL holds room names (teachers), and
// `htmlPrivate` also sends no-referrer, so it can't leak through a link click.

import { decodePacketLink } from "@sd/shared";
import { escapeHtml, htmlPrivate, renderIssuePage, type PagesEnv } from "../../_lib/page.js";

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  const url = new URL(context.request.url);
  const slug = String(context.params.slug ?? "");
  const packet = decodePacketLink(url.searchParams.get("p"));

  if (!packet) {
    return htmlPrivate(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="robots" content="noindex" />` +
        `<meta name="viewport" content="width=device-width, initial-scale=1" /><title>Link not valid</title></head>` +
        `<body style="font-family:system-ui;padding:24px;max-width:36em">` +
        `<p>This print link is incomplete or too large. Ask whoever sent it to copy it again from ` +
        `“Print for classrooms”.</p>` +
        `<p><a href="/n/${escapeHtml(encodeURIComponent(slug))}">Read this issue instead</a></p></body></html>`,
      400,
    );
  }

  return renderIssuePage(context.env, {
    apiPath: `/newsletter-public/issues/${encodeURIComponent(slug)}`,
    canonical: `${url.origin}/n/${encodeURIComponent(slug)}`,
    archiveHref: "",
    printHref: "",
    print: true,
    cacheable: false,
    issueUrl: "",
    notFoundHint: "That issue isn't available.",
    packet,
  });
};
