// GET /admin/issues/:id/print-packet — every copy of an issue for every
// classroom, in one print job (invariant 36).
//
// A sibling of IssuePrint (same reasons for being an SPA route: the session
// cookie is host-only to the API) and it renders the issue through the same
// `build`, once. The packet is that one rendering repeated per copy with a
// divider sheet before each classroom's stack — printing, not a PDF renderer
// (invariant 16): choose "Save as PDF" in the dialog for the file.
//
// The room list is read from the server rather than passed in the URL, so the
// dialog's Save is what this page prints and a bookmarked link stays current.

import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import type { NewsletterPrintRoomsDTO } from "@sd/shared";
import {
  NEWSLETTER_WEB_CSS,
  PACKET_CSS,
  packetTotalCopies,
  renderPacketHtml,
} from "@sd/shared";
import { api, errorMessage } from "../lib/api.js";
import { build } from "./IssuePrint.js";

const IMAGE_WAIT_MS = 15_000;

export function IssuePacketPrint() {
  const { id = "" } = useParams();
  const [issueHtml, setIssueHtml] = useState<string | null>(null);
  const [rooms, setRooms] = useState<NewsletterPrintRoomsDTO | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [issueRes, settingsRes, eventsRes, roomsRes] = await Promise.all([
          api.issue(id),
          api.settings(),
          api.issuePreviewEvents(id),
          api.printRooms(),
        ]);
        if (!alive) return;
        const list = roomsRes.printRooms;
        const copies = packetTotalCopies(list);
        if (copies === 0) {
          setError("No copies are set up yet. Close this tab and add classrooms in “Print for classrooms”.");
          return;
        }
        setTotal(copies);
        setRooms(list);
        setIssueHtml(build(issueRes.issue, settingsRes.settings, eventsRes.eventsSnapshot));
      } catch (err) {
        if (alive) setError(errorMessage(err, "Couldn't load that issue."));
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const html =
    issueHtml !== null && rooms !== null ? renderPacketHtml(issueHtml, rooms) : null;

  // Same wait as IssuePrint, over the DISTINCT images: the copies share URLs,
  // so the first few downloads settle all of them.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (html === null || !body.current) return;
    let cancelled = false;
    let frame = 0;
    const unique = new Map<string, HTMLImageElement>();
    for (const img of Array.from(body.current.querySelectorAll("img"))) {
      if (!unique.has(img.currentSrc || img.src)) unique.set(img.currentSrc || img.src, img);
    }
    const pending = Array.from(unique.values())
      .filter((img) => !img.complete)
      .map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
      );
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, IMAGE_WAIT_MS));
    void Promise.race([Promise.all(pending), timeout]).then(() => {
      if (cancelled) return;
      frame = requestAnimationFrame(() => window.print());
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [html]);

  if (error) return <p style={{ padding: 24, fontFamily: "system-ui" }}>{error}</p>;
  if (html === null) return <p style={{ padding: 24, fontFamily: "system-ui" }}>Preparing…</p>;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: NEWSLETTER_WEB_CSS + "\n" + PACKET_CSS }} />
      <p className="pk-screen-note" style={{ padding: "12px 16px", fontFamily: "system-ui", margin: 0 }}>
        {total} copies. In the print dialog choose “Save as PDF” to keep a file, or print directly.
        Each classroom's stack starts with a labelled divider sheet.
      </p>
      <style>{`@media print{.pk-screen-note{display:none}}`}</style>
      <div ref={body} dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}
