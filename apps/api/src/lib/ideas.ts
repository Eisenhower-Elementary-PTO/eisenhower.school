// Ideas (invariant 38): the gates, the reads and the one insert.
//
// The promise to an anonymous author is that no member, moderator or
// administrator can look up who wrote an idea, and it is kept by not writing
// that down ANYWHERE: no author column value, no audit draft, no posting
// counter, no timestamp finer than a day, and a random id and rowid. A change
// that adds any of those for a 'staff' idea breaks the promise, even when the
// value is never served.

import type { IdeaAccessDTO, IdeaBoardDTO, IdeaDTO, IdeaRoundDTO, IdeaStatus, IdeaByline } from "@sd/shared";
import { IDEA_MAX_LENGTH, resolveTimeZone } from "@sd/shared";
import type { AuthContext, Env } from "../env.js";
import { sha256 } from "./crypto.js";
import { displayName, personListableSql } from "./privacy.js";
import { rosterAccess } from "./rosterGate.js";

export const IDEA_MODERATOR_SETTING = "ideas_moderator_group_id";
export const IDEA_STAFF_SETTING = "ideas_staff_group_id";

/** Named ideas one account may post in a school day. */
export const NAMED_PER_DAY = 3;
/** Anonymous ideas that may wait for review at once. The stand-in for a
 *  per-person limit, which would have to record who posted. */
export const PENDING_CAP = 50;
export const QUESTION_MAX = 140;
export const REASON_MAX = 280;

export class IdeaError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 429 = 400) {
    super(message);
  }
}

export function schoolDay(env: Env, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: resolveTimeZone(env.SCHOOL_TIMEZONE),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export interface IdeaGate {
  canRead: boolean;
  canModerate: boolean;
  canPostAnonymously: boolean;
  moderatorGroupId: string | null;
  staffGroupId: string | null;
}

export async function ideaGate(env: Env, auth: AuthContext): Promise<IdeaGate> {
  const moderator = await rosterAccess(env, IDEA_MODERATOR_SETTING, auth);
  // Deliberately without the system-admin shortcut: an admin who is not on the
  // roster must not publish something labelled as a teacher's or staff member's.
  const staff = await rosterAccess(env, IDEA_STAFF_SETTING, { userId: auth.userId, isSystemAdmin: false });
  return {
    canRead: auth.isApproved || moderator.canUse || staff.canUse,
    canModerate: moderator.canUse,
    canPostAnonymously: staff.canUse && !auth.isMasquerading,
    moderatorGroupId: moderator.groupId,
    staffGroupId: staff.groupId,
  };
}

/** What each author is called, through the enumeration gate (invariant 21).
 *  A Person who is not a student, the longest-held first. A withheld or
 *  missing name is simply absent from the map. */
async function authorNames(env: Env, auth: AuthContext, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(userIds)].filter(Boolean);
  const listable = personListableSql(auth.userId, auth.isSystemAdmin, "p", auth.isApproved);
  // D1 allows 100 bound variables a statement.
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const rows = await env.DB.prepare(
      `SELECT c.user_id, p.first_name, p.last_name, p.last_name_visibility
         FROM control c JOIN person p ON p.id = c.person_id
        WHERE c.user_id IN (${chunk.map(() => "?").join(",")})
          AND NOT EXISTS (SELECT 1 FROM capability_grant g
                           WHERE g.person_id = p.id AND g.capability = 'student')
          AND ${listable.sql}
        ORDER BY c.since`,
    )
      .bind(...chunk, ...listable.binds)
      .all<{ user_id: string; first_name: string; last_name: string | null; last_name_visibility: "full" | "initial" }>();
    for (const r of rows.results) {
      if (out.has(r.user_id)) continue;
      out.set(r.user_id, displayName(r.first_name, r.last_name, r.last_name_visibility, r.user_id === auth.userId));
    }
  }
  return out;
}

export async function accessOf(env: Env, auth: AuthContext): Promise<IdeaAccessDTO> {
  const gate = await ideaGate(env, auth);
  const names = await authorNames(env, auth, [auth.userId]);
  return { ...gate, isSystemAdmin: auth.isSystemAdmin, postingAs: names.get(auth.userId) ?? null };
}

interface RoundRow {
  id: string;
  question: string;
  closes_on: string;
}

function roundDto(env: Env, r: RoundRow): IdeaRoundDTO {
  return { id: r.id, question: r.question, closesOn: r.closes_on, closed: r.closes_on < schoolDay(env) };
}

export async function listRounds(env: Env): Promise<IdeaRoundDTO[]> {
  const rows = await env.DB.prepare(
    "SELECT id, question, closes_on FROM idea_round ORDER BY closes_on DESC, id",
  ).all<RoundRow>();
  return rows.results.map((r) => roundDto(env, r));
}

export interface IdeaRow {
  id: string;
  round_id: string | null;
  body: string;
  byline: IdeaByline;
  author_user_id: string | null;
  status: IdeaStatus;
  live_on: string | null;
  hidden_reason: string | null;
  receipt_hash: string | null;
  votes: number;
  you_voted: number;
}

const IDEA_SELECT = `SELECT i.id, i.round_id, i.body, i.byline, i.author_user_id, i.status, i.live_on,
       i.hidden_reason, i.receipt_hash,
       (SELECT COUNT(*) FROM idea_vote v WHERE v.idea_id = i.id) AS votes,
       EXISTS (SELECT 1 FROM idea_vote v WHERE v.idea_id = i.id AND v.user_id = ?) AS you_voted
  FROM idea i`;

/** The one projection, field by field: `author_user_id` and `receipt_hash`
 *  never leave the server. */
async function ideaDtos(env: Env, auth: AuthContext, rows: IdeaRow[], seesReason: (r: IdeaRow) => boolean): Promise<IdeaDTO[]> {
  const names = await authorNames(
    env,
    auth,
    rows.flatMap((r) => (r.byline === "named" && r.author_user_id ? [r.author_user_id] : [])),
  );
  return rows.map((r) => ({
    id: r.id,
    roundId: r.round_id,
    body: r.body,
    byline: r.byline,
    authorName: r.byline === "named" && r.author_user_id ? (names.get(r.author_user_id) ?? null) : null,
    status: r.status,
    sharedOn: r.live_on,
    hiddenReason: seesReason(r) ? r.hidden_reason : null,
    votes: r.votes,
    youVoted: !!r.you_voted,
    yours: r.author_user_id === auth.userId,
  }));
}

/** Everything live, plus the viewer's own named ideas that were hidden, so
 *  they learn why. */
export async function loadBoard(env: Env, auth: AuthContext): Promise<IdeaBoardDTO> {
  const rows = await env.DB.prepare(
    `${IDEA_SELECT}
      WHERE i.status = 'live' OR (i.status = 'hidden' AND i.author_user_id = ?)
      ORDER BY votes DESC, i.live_on DESC, i.id`,
  )
    .bind(auth.userId, auth.userId)
    .all<IdeaRow>();
  return {
    rounds: await listRounds(env),
    ideas: await ideaDtos(env, auth, rows.results, (r) => r.author_user_id === auth.userId),
  };
}

/** The moderators' queue. Ordered by the random id, so position in the list
 *  says nothing about when something arrived. */
export async function loadQueue(env: Env, auth: AuthContext): Promise<IdeaDTO[]> {
  const rows = await env.DB.prepare(
    `${IDEA_SELECT} WHERE i.status IN ('pending', 'approved', 'hidden') ORDER BY i.id`,
  )
    .bind(auth.userId)
    .all<IdeaRow>();
  return ideaDtos(env, auth, rows.results, () => true);
}

export async function ideaById(env: Env, auth: AuthContext, id: string): Promise<IdeaRow | null> {
  return env.DB.prepare(`${IDEA_SELECT} WHERE i.id = ?`).bind(auth.userId, id).first<IdeaRow>();
}

/** The anonymous author's view of their own ideas, by receipt. */
export async function ideasByReceipt(env: Env, auth: AuthContext, receipts: unknown): Promise<IdeaDTO[]> {
  const list = Array.isArray(receipts) ? receipts.slice(0, 40) : [];
  const rows: IdeaRow[] = [];
  for (const item of list) {
    const { id, receipt } = (item ?? {}) as { id?: unknown; receipt?: unknown };
    if (typeof id !== "string" || typeof receipt !== "string") continue;
    const row = await ideaById(env, auth, id);
    if (row && (await holdsReceipt(row, receipt))) rows.push(row);
  }
  return ideaDtos(env, auth, rows, () => true);
}

export async function holdsReceipt(row: IdeaRow, receipt: unknown): Promise<boolean> {
  return !!row.receipt_hash && typeof receipt === "string" && row.receipt_hash === (await sha256(receipt));
}

export function cleanText(value: unknown, max: number, what: string): string {
  const s = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!s) throw new IdeaError(`${what} is required.`);
  if (Array.from(s).length > max) throw new IdeaError(`${what} must be ${max} characters or fewer.`);
  return s;
}

/** A round that can still be posted to and voted in. Null is the open board. */
export async function openRound(env: Env, value: unknown): Promise<string | null> {
  if (value === null || value === undefined || value === "") return null;
  const row = await env.DB.prepare("SELECT id, question, closes_on FROM idea_round WHERE id = ?")
    .bind(String(value))
    .first<RoundRow>();
  if (!row) throw new IdeaError("That round no longer exists.", 404);
  if (roundDto(env, row).closed) throw new IdeaError("That round has closed.");
  return row.id;
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A positive 48-bit integer: row order must not be insertion order. */
function randomRowid(): number {
  const [hi, lo] = crypto.getRandomValues(new Uint32Array(2));
  return (hi! & 0xffff) * 0x1_0000_0000 + lo! + 1;
}

export async function createIdea(
  env: Env,
  auth: AuthContext,
  gate: IdeaGate,
  input: { body?: unknown; roundId?: unknown; anonymous?: unknown },
): Promise<{ id: string; status: IdeaStatus; receipt: string | null }> {
  const body = cleanText(input.body, IDEA_MAX_LENGTH, "An idea");
  const roundId = await openRound(env, input.roundId);
  const anonymous = input.anonymous === true;
  const day = schoolDay(env);
  const id = randomHex(16);

  if (anonymous) {
    // Refused, never quietly posted under a name.
    if (!gate.canPostAnonymously) throw new IdeaError("Anonymous posting is for teachers and staff.", 403);
    const waiting = await env.DB.prepare("SELECT COUNT(*) AS n FROM idea WHERE status = 'pending'").first<{ n: number }>();
    if ((waiting?.n ?? 0) >= PENDING_CAP) {
      throw new IdeaError("The review queue is full. Please try again in a few days.", 429);
    }
  } else if (!gate.canModerate) {
    const mine = await env.DB.prepare("SELECT COUNT(*) AS n FROM idea WHERE author_user_id = ? AND posted_on = ?")
      .bind(auth.userId, day)
      .first<{ n: number }>();
    if ((mine?.n ?? 0) >= NAMED_PER_DAY) {
      throw new IdeaError(`You can post ${NAMED_PER_DAY} ideas a day.`, 429);
    }
  }

  const receipt = anonymous ? randomHex(32) : null;
  const status: IdeaStatus = anonymous ? "pending" : "live";
  await env.DB.prepare(
    `INSERT INTO idea (rowid, id, round_id, body, byline, author_user_id, status, posted_on, live_on, receipt_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      randomRowid(),
      id,
      roundId,
      body,
      anonymous ? "staff" : "named",
      anonymous ? null : auth.userId,
      status,
      day,
      anonymous ? null : day,
      receipt ? await sha256(receipt) : null,
    )
    .run();
  return { id, status, receipt };
}

export async function deleteIdea(env: Env, id: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM idea_vote WHERE idea_id = ?").bind(id),
    env.DB.prepare("DELETE FROM idea WHERE id = ?").bind(id),
  ]);
}
