// The classroom print packet: every copy of one issue, for every room, in a
// single print job (invariant 36).
//
// Two halves live here so the API and the app can't disagree:
//   · the stored shape (`NewsletterPrintRoomsDTO`) and `coercePrintRooms`, the
//     one place a client's word becomes stored state;
//   · `renderPacketHtml`, which lays the packet out from an already-rendered
//     issue — it never renders the issue itself (invariant 9) and only ever
//     repeats what `renderNewsletterIssuePageHtml` returned.
//
// It is printing, not a PDF renderer (invariant 16): the browser's "Save as
// PDF" is the PDF.

import { escapeHtml } from "./newsletterRender.js";

/** One classroom's standing order. Free text on purpose: the district's room
 *  names are four segments long and the office types what it hands out. */
export interface NewsletterPrintRoomDTO {
  id: string;
  /** "Gr 2 - Shrestha", "Kindergarten AM" — whatever the office calls it. */
  name: string;
  /** "Rm 12". Optional; shown beside the name on the divider sheet. */
  room: string;
  copies: number;
}

/** The persisted order list, reused for every issue. */
export interface NewsletterPrintRoomsDTO {
  rooms: NewsletterPrintRoomDTO[];
  /** Extra copies left in the front office; 0 prints none. */
  officeCopies: number;
}

export const MAX_PRINT_ROOMS = 100;
export const MAX_COPIES_PER_ROOM = 200;
/** One print job's ceiling. The browser holds every copy in memory at once, so
 *  an unbounded list is a tab that dies after the office has waited for it. */
export const MAX_PACKET_COPIES = 1500;

const MAX_LABEL = 80;

function label(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_LABEL) : "";
}

function count(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), MAX_COPIES_PER_ROOM) : 0;
}

/** Arbitrary input → the stored shape. A row with neither a name nor a room is
 *  dropped (an empty line in the dialog isn't a classroom); ids are kept when
 *  well-formed so React keys stay stable across a save, else minted by `mint`. */
export function coercePrintRooms(raw: unknown, mint: () => string): NewsletterPrintRoomsDTO {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rooms: NewsletterPrintRoomDTO[] = [];
  const seen = new Set<string>();
  if (Array.isArray(r.rooms)) {
    for (const item of r.rooms.slice(0, MAX_PRINT_ROOMS)) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const name = label(o.name);
      const room = label(o.room);
      if (!name && !room) continue;
      let id = typeof o.id === "string" && /^[\w-]{1,40}$/.test(o.id) ? o.id : "";
      if (!id || seen.has(id)) id = mint();
      seen.add(id);
      rooms.push({ id, name, room, copies: count(o.copies) });
    }
  }
  return { rooms, officeCopies: count(r.officeCopies) };
}

/** The directory's classroom groups ("Grade 2 · Juntos · Pam Shrestha · Rm 322")
 *  as print rows: the LIST is the directory's, the COUNTS are what the editors
 *  typed (stored by group id). A group with no saved count prints 0 until
 *  someone sets one; a stored row whose group is gone is dropped. Names are
 *  read by shape, not position, like `shortClassroomName` (invariant 18). */
export function printRoomsFromDirectory(
  groups: { id: string; name: string }[],
  stored: NewsletterPrintRoomsDTO,
): NewsletterPrintRoomsDTO {
  const saved = new Map(stored.rooms.map((r) => [r.id, r.copies]));
  const rooms = groups.map((g) => {
    const segs = g.name.split("·").map((x) => x.trim()).filter(Boolean);
    const roomIdx = segs.findIndex((x) => /\b(?:rm|room)\b/i.test(x) && /\d/.test(x));
    const room = roomIdx >= 0 ? segs[roomIdx]! : "";
    const gradeSeg = segs.find((x) => /^pre-?\s*k\b|kindergarten|\bgrade\b/i.test(x)) ?? "";
    const grade = /^pre-?\s*k\b/i.test(gradeSeg)
      ? "Pre-K"
      : /kindergarten/i.test(gradeSeg)
        ? "K"
        : /\bgrade\s*(\d{1,2})\b/i.test(gradeSeg)
          ? `Gr ${/\bgrade\s*(\d{1,2})\b/i.exec(gradeSeg)![1]}`
          : "";
    const teacher = roomIdx > 0 ? segs[roomIdx - 1]! : (segs.at(-1) ?? g.name);
    const name = label(grade && teacher && !/^pre-?\s*k\b|kindergarten|\bgrade\b/i.test(teacher) ? `${grade} - ${teacher}` : g.name);
    return { id: g.id, name, room: label(room), copies: saved.get(g.id) ?? 0 };
  });
  const order = (k: string) => (k === "~" ? 99 : k === "K" ? 0 : Number(k) || -1); // Pre-K (key "0") first
  rooms.sort(
    (x, y) =>
      order(gradeOfRoomName(x.name).key) - order(gradeOfRoomName(y.name).key) || x.name.localeCompare(y.name),
  );
  return { rooms, officeCopies: 0 };
}

export function packetTotalCopies(p: NewsletterPrintRoomsDTO): number {
  return p.rooms.reduce((sum, r) => sum + r.copies, 0) + p.officeCopies;
}

/** One divider sheet. Full page, large type, a heavy border: it is the
 *  thing that sticks out of a stack, and it prints in black and white. */
function divider(title: string, subtitle: string, copies: number, index: number, of: number): string {
  return (
    `<section class="pk-divider">` +
    `<div class="pk-divider-kicker">Stack ${index} of ${of}</div>` +
    `<h1 class="pk-divider-title">${escapeHtml(title)}</h1>` +
    (subtitle ? `<div class="pk-divider-sub">${escapeHtml(subtitle)}</div>` : "") +
    `<div class="pk-divider-what">This is the PTO newsletter.</div>` +
    `<div class="pk-divider-count">${copies} ${copies === 1 ? "copy" : "copies"} follow${copies === 1 ? "s" : ""}</div>` +
    `<div class="pk-divider-note">Remove this sheet before handing out.</div>` +
    `</section>` +
    // The divider is a sheet's FRONT; this is its back. Without it the next
    // copy would start on the reverse of the divider and every copy after it
    // would print with its two pages split across two sheets.
    `<div class="pk-back" aria-hidden="true"></div>`
  );
}

/** Print-only layout for the packet. Pages are Letter and margin-free here:
 *  `NEWSLETTER_PRINT_RULES` owns the issue's own @page and margins. */
export const PACKET_CSS = `
.pk-divider{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
  min-height:9in;border:6px solid #111;margin:0;padding:.5in;box-sizing:border-box;break-after:page;page-break-after:always;color:#111;background:#fff;
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.pk-divider-kicker{font-size:16px;letter-spacing:.14em;text-transform:uppercase;font-weight:700}
.pk-divider-title{font-size:56px;line-height:1.1;margin:.3in 0 .1in;font-weight:800}
.pk-divider-sub{font-size:30px;font-weight:600}
.pk-divider-what{margin-top:.4in;font-size:26px;font-weight:700}
.pk-divider-count{margin-top:.5in;font-size:34px;font-weight:800;border-top:4px solid #111;border-bottom:4px solid #111;padding:.12in .4in}
.pk-divider-note{margin-top:.3in;font-size:14px}
/* One copy is ONE SHEET, front and back: it starts on a fresh page and is held
   to two pages' height (19.9in of the 2 x 10in the margins leave), so a one-page
   issue still leaves its reverse blank and the next copy starts on a new sheet
   under duplex printing. An issue longer than two pages can't be fixed here —
   the editor's page estimate is what warns about that. */
.pk-copy{break-before:page;page-break-before:always;min-height:19.9in}
.pk-back{height:9in;break-after:page;page-break-after:always}
.pk-back + .pk-copy{break-before:auto;page-break-before:auto}
@media screen{
  .pk-divider{margin:16px auto;max-width:6.5in;background:#fff}
  .pk-copy{margin:16px auto;max-width:720px;border-top:2px dashed #999;min-height:0}
  .pk-back{display:none}
}
`.trim();

export interface PacketStack {
  title: string;
  subtitle: string;
  copies: number;
}

/** The stacks in print order: rooms as listed, then the office. Zero-copy rows
 *  are skipped so a room that opted out this issue doesn't print a divider
 *  over nothing. */
export function packetStacks(p: NewsletterPrintRoomsDTO): PacketStack[] {
  const out: PacketStack[] = [];
  for (const r of p.rooms) {
    if (r.copies <= 0) continue;
    out.push({ title: r.name || r.room, subtitle: r.name && r.room ? r.room : "", copies: r.copies });
  }
  if (p.officeCopies > 0) {
    out.push({ title: "Front office", subtitle: "General copies", copies: p.officeCopies });
  }
  return out;
}

/** The whole packet as markup. `issueHtml` is the complete result of
 *  `renderNewsletterIssuePageHtml` and is repeated verbatim `copies` times; the
 *  caller shows it with `NEWSLETTER_WEB_CSS` + `PACKET_CSS`. */
export function renderPacketHtml(issueHtml: string, p: NewsletterPrintRoomsDTO): string {
  const stacks = packetStacks(p);
  return stacks
    .map((s, i) => {
      const copy = `<div class="pk-copy">${issueHtml}</div>`;
      return divider(s.title, s.subtitle, s.copies, i + 1, stacks.length) + copy.repeat(s.copies);
    })
    .join("");
}

// ---- The shareable link -----------------------------------------------------
//
// A public page that prints the packet needs the room list, and the standing
// list is the editors' (invariant 36: room names are teachers' names, and
// there is deliberately no public read of it). So the LINK carries the list:
// whoever an editor sends it to can print exactly that packet, and nobody can
// read the stored list by guessing a URL. The Function that serves it never
// touches the API for rooms — it decodes what the URL says, through
// `coercePrintRooms` and the same caps the editor's dialog enforces.

/** Longest `p` value the decoder will look at. 100 rooms at full label length
 *  is ~17 KB of JSON; real lists are a tenth of that, and an edge URL has to
 *  fit in ~16 KB anyway. */
export const MAX_PACKET_LINK_LENGTH = 8000;

// This package compiles without the DOM lib; these globals exist in the
// browser, Workers and Node alike, so declare just what is used.
declare function btoa(s: string): string;
declare function atob(s: string): string;
declare class TextEncoder { encode(s: string): Uint8Array }
declare class TextDecoder {
  constructor(label?: string, opts?: { fatal?: boolean });
  decode(b: Uint8Array): string;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin as unknown as ArrayLike<string>, (c: string) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** The list as the `p` query value: `[[name, room, copies], …, officeCopies]`
 *  → JSON → UTF-8 → base64url. Compact on purpose (ids are not carried). */
export function encodePacketLink(p: NewsletterPrintRoomsDTO): string {
  const rows = p.rooms
    .filter((r) => r.copies > 0)
    .map((r) => [r.name, r.room, r.copies] as const);
  return toBase64Url(new TextEncoder().encode(JSON.stringify({ r: rows, o: p.officeCopies })));
}

/** `p` → a packet, or null for anything malformed, empty or over the print
 *  job's ceiling. Never throws: it reads a stranger's query string. */
export function decodePacketLink(raw: string | null | undefined): NewsletterPrintRoomsDTO | null {
  if (!raw || raw.length > MAX_PACKET_LINK_LENGTH) return null;
  const bytes = fromBase64Url(raw);
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const o = parsed as { r?: unknown; o?: unknown };
  const rows = Array.isArray(o.r) ? o.r : [];
  let n = 0;
  const packet = coercePrintRooms(
    {
      rooms: rows.map((row) =>
        Array.isArray(row) ? { name: row[0], room: row[1], copies: row[2] } : null,
      ),
      officeCopies: o.o,
    },
    () => `link-${++n}`,
  );
  const total = packetTotalCopies(packet);
  return total > 0 && total <= MAX_PACKET_COPIES ? packet : null;
}

// ---- Splitting the packet by grade -------------------------------------------
//
// One print job of every room is ~1,000 pages and some browsers choke saving
// it, so the editor can share one link per GRADE instead. Room names are free
// text (`Gr 2 - Shrestha`, `Grade 2 · Juntos · Rm 322`, `Kindergarten AM`), so
// the grade is read by shape, like `shortClassroomName`; a name that doesn't
// parse lands in "Other" rather than being dropped.

export interface PacketGroup {
  key: string;
  label: string;
  packet: NewsletterPrintRoomsDTO;
  copies: number;
}

/** "Gr 2 - Shrestha" → { key: "2", label: "Grade 2" }; kindergarten → "K". */
export function gradeOfRoomName(name: string): { key: string; label: string } {
  // The school's own style leads with the grade: "5-CS - Name", "K-J - Name",
  // "Pre-k xx - Name", and spans like "K-1 LTL" / "2-5 LTL" (the FIRST grade
  // places it).
  if (/^\s*pre-?\s*k\b/i.test(name)) return { key: "0", label: "Pre-K" };
  if (/^\s*k(?![a-z])/i.test(name)) return { key: "K", label: "Kindergarten" };
  const lead = /^\s*(\d{1,2})(?!\d)/.exec(name);
  if (lead) return { key: String(Number(lead[1])), label: `Grade ${Number(lead[1])}` };
  const g = /\b(?:gr|grade)\.?\s*(\d{1,2})\b/i.exec(name);
  if (g) return { key: String(Number(g[1])), label: `Grade ${Number(g[1])}` };
  if (/\bkindergarten\b|(^|[\s·-])k(\s|$|·|-)/i.test(name)) return { key: "K", label: "Kindergarten" };
  return { key: "~", label: "Other rooms" };
}

/** One print job's page ceiling: a long PDF is slow to build and some browsers
 *  won't save it. */
export const MAX_PACKET_PAGES = 500;

/** PDF pages a packet prints: each copy is a sheet front and back (2), and each
 *  room's divider is a sheet plus its blank back (2). Zero-copy rooms print
 *  nothing. */
export function packetPages(p: NewsletterPrintRoomsDTO): number {
  let pages = 0;
  for (const r of p.rooms) if (r.copies > 0) pages += r.copies * 2 + 2;
  return pages;
}

const GRADE_WORD: Record<string, string> = {
  "0": "Pre-K", K: "K", "1": "1st", "2": "2nd", "3": "3rd", "4": "4th", "5": "5th", "~": "other",
};
const gradeWord = (k: string) => GRADE_WORD[k] ?? `${k}th`;

/** The print jobs: grades in order (Pre-K, K, 1 … 5, then rooms whose grade
 *  can't be read), packed together while a job stays within MAX_PACKET_PAGES.
 *  A grade is never split, and one that is over the ceiling alone gets its own
 *  job. Recomputed from the counts, so a change re-cuts the jobs. Zero-copy
 *  rooms are skipped; every room lands in exactly one job. */
export function packetGroups(p: NewsletterPrintRoomsDTO): PacketGroup[] {
  const order = (k: string) => (k === "~" ? 99 : k === "K" ? 0.5 : Number(k));
  const byGrade = new Map<string, NewsletterPrintRoomDTO[]>();
  for (const r of p.rooms) {
    if (r.copies <= 0) continue;
    const k = gradeOfRoomName(r.name || r.room).key;
    byGrade.set(k, [...(byGrade.get(k) ?? []), r]);
  }
  const grades = [...byGrade.keys()].sort((a, b) => order(a) - order(b));
  const jobs: { keys: string[]; rooms: NewsletterPrintRoomDTO[] }[] = [];
  for (const k of grades) {
    const rooms = byGrade.get(k)!;
    const last = jobs[jobs.length - 1];
    if (last && packetPages({ rooms: [...last.rooms, ...rooms], officeCopies: 0 }) <= MAX_PACKET_PAGES) {
      last.keys.push(k);
      last.rooms.push(...rooms);
    } else {
      jobs.push({ keys: [k], rooms: [...rooms] });
    }
  }
  return jobs.map((j) => ({
    key: j.keys.join("-"),
    label: j.keys.map(gradeWord).join(" / "),
    packet: { rooms: j.rooms, officeCopies: 0 },
    copies: j.rooms.reduce((n, r) => n + r.copies, 0),
  }));
}
