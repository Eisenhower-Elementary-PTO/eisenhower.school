// Ideas (invariant 38). Members only; there is no public twin.
//
// Audit: named posts, withdrawals and moderator acts are logged. An ANONYMOUS
// post or withdrawal pushes nothing, on purpose — the log records the actor
// and the time and is never deleted. Votes push nothing either.

import { Hono } from "hono";
import type { Context } from "hono";
import type { AuthContext, HonoEnv } from "../env.js";
import { setSetting } from "../lib/db.js";
import {
  IDEA_MODERATOR_SETTING,
  IDEA_STAFF_SETTING,
  IdeaError,
  QUESTION_MAX,
  REASON_MAX,
  accessOf,
  cleanText,
  createIdea,
  deleteIdea,
  holdsReceipt,
  ideaById,
  ideaGate,
  ideasByReceipt,
  loadBoard,
  loadQueue,
  openRound,
  schoolDay,
  type IdeaGate,
} from "../lib/ideas.js";
import { genericGroups, groupExists } from "../lib/rosterGate.js";
import { ulid } from "../lib/ids.js";
import { requireAuth } from "../middleware/session.js";

export const ideas = new Hono<HonoEnv>();

function guarded(fn: (c: Context<HonoEnv>) => Promise<Response>) {
  return async (c: Context<HonoEnv>): Promise<Response> => {
    try {
      return await fn(c);
    } catch (err) {
      if (err instanceof IdeaError) {
        return c.json({ error: err.code, message: err.message }, err.status);
      }
      throw err;
    }
  };
}

async function requireReader(c: Context<HonoEnv>): Promise<{ auth: AuthContext; gate: IdeaGate }> {
  const auth = requireAuth(c);
  const gate = await ideaGate(c.env, auth);
  if (!gate.canRead) throw new IdeaError("You don't have access to Ideas yet.", 403);
  return { auth, gate };
}

/** A write. An admin masquerading may look but not speak or vote for anyone —
 *  an anonymous post made that way would leave no trace of who made it.
 *  JSON only, so a cross-site form cannot make the request. */
async function requireWriter(c: Context<HonoEnv>): Promise<{ auth: AuthContext; gate: IdeaGate }> {
  const who = await requireReader(c);
  if (who.auth.isMasquerading) throw new IdeaError("Not available while viewing as someone else.", 403);
  // The media type exactly: `text/plain;x=application/json` skips preflight.
  const type = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") throw new IdeaError("Expected JSON.");
  return who;
}

async function requireModerator(c: Context<HonoEnv>): Promise<AuthContext> {
  const { auth, gate } = c.req.method === "GET" ? await requireReader(c) : await requireWriter(c);
  if (!gate.canModerate) throw new IdeaError("Moderators only.", 403);
  return auth;
}

function json(c: Context<HonoEnv>): Promise<Record<string, unknown>> {
  return c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
}

const param = (c: Context<HonoEnv>) => c.req.param("id") ?? "";

/** Outside the gate, so a refused member gets an answer rather than a spinner. */
ideas.get("/access", guarded(async (c) => c.json(await accessOf(c.env, requireAuth(c)))));

ideas.get(
  "/board",
  guarded(async (c) => {
    const { auth } = await requireReader(c);
    return c.json(await loadBoard(c.env, auth));
  }),
);

ideas.post(
  "/",
  guarded(async (c) => {
    const { auth, gate } = await requireWriter(c);
    if (c.env.IDEA_LIMIT) {
      const { success } = await c.env.IDEA_LIMIT.limit({ key: auth.userId });
      if (!success) throw new IdeaError("Slow down a moment, then try again.", 429, "slow_down");
    }
    const made = await createIdea(c.env, auth, gate, await json(c));
    // Nothing at all for an anonymous idea — see the header.
    if (!made.receipt) c.var.audit.push({ action: "idea.posted", entityKind: "idea", entityId: made.id });
    return c.json(made, 201);
  }),
);

ideas.post(
  "/mine",
  guarded(async (c) => {
    const { auth } = await requireReader(c);
    return c.json({ ideas: await ideasByReceipt(c.env, auth, (await json(c)).receipts) });
  }),
);

/** Withdraw your own: by account for a named idea, by receipt for an
 *  anonymous one. */
ideas.delete(
  "/:id",
  guarded(async (c) => {
    const { auth } = await requireWriter(c);
    const row = await ideaById(c.env, auth, param(c));
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.author_user_id === auth.userId) {
      await deleteIdea(c.env, row.id);
      c.var.audit.push({ action: "idea.withdrawn", entityKind: "idea", entityId: row.id });
    } else if (await holdsReceipt(row, (await json(c)).receipt)) {
      await deleteIdea(c.env, row.id);
    } else {
      throw new IdeaError("That idea isn't yours.", 403);
    }
    return c.json({ ok: true });
  }),
);

async function vote(c: Context<HonoEnv>, on: boolean): Promise<Response> {
  const { auth } = await requireWriter(c);
  const row = await ideaById(c.env, auth, param(c));
  if (!row || row.status !== "live") return c.json({ error: "not_found" }, 404);
  await openRound(c.env, row.round_id);
  await c.env.DB.prepare(
    on
      ? "INSERT OR IGNORE INTO idea_vote (idea_id, user_id) VALUES (?, ?)"
      : "DELETE FROM idea_vote WHERE idea_id = ? AND user_id = ?",
  )
    .bind(row.id, auth.userId)
    .run();
  return c.json({ ok: true });
}

ideas.put("/:id/vote", guarded((c) => vote(c, true)));
ideas.delete("/:id/vote", guarded((c) => vote(c, false)));

// ── Moderators ──────────────────────────────────────────────────────────────

ideas.get(
  "/queue",
  guarded(async (c) => c.json({ ideas: await loadQueue(c.env, await requireModerator(c)) })),
);

ideas.post(
  "/:id/approve",
  guarded(async (c) => {
    await requireModerator(c);
    const res = await c.env.DB.prepare("UPDATE idea SET status = 'approved' WHERE id = ? AND status = 'pending'")
      .bind(param(c))
      .run();
    if (res.meta.changes) c.var.audit.push({ action: "idea.approved", entityKind: "idea", entityId: param(c) });
    return c.json({ ok: true });
  }),
);

/** Publish everything approved at once, so that one idea appearing does not
 *  point back at the moment its author wrote it. */
ideas.post(
  "/release",
  guarded(async (c) => {
    await requireModerator(c);
    const res = await c.env.DB.prepare("UPDATE idea SET status = 'live', live_on = ? WHERE status = 'approved'")
      .bind(schoolDay(c.env))
      .run();
    const count = res.meta.changes ?? 0;
    if (count) c.var.audit.push({ action: "idea.released", entityKind: "idea", detail: { count } });
    return c.json({ ok: true, count });
  }),
);

ideas.post(
  "/:id/hide",
  guarded(async (c) => {
    await requireModerator(c);
    const raw = (await json(c)).reason;
    const reason = typeof raw === "string" && raw.trim() ? cleanText(raw, REASON_MAX, "A note") : null;
    const res = await c.env.DB.prepare(
      "UPDATE idea SET status = 'hidden', hidden_reason = ?, public_at = NULL WHERE id = ? AND status <> 'hidden'",
    )
      .bind(reason, param(c))
      .run();
    if (res.meta.changes) c.var.audit.push({ action: "idea.hidden", entityKind: "idea", entityId: param(c) });
    return c.json({ ok: true });
  }),
);

/** Put a published idea on the public list, or take it off. */
ideas.post(
  "/:id/public",
  guarded(async (c) => {
    await requireModerator(c);
    const on = (await json(c)).public === true;
    const res = await c.env.DB.prepare(
      on
        ? "UPDATE idea SET public_at = ? WHERE id = ? AND status = 'live' AND public_at IS NULL"
        : "UPDATE idea SET public_at = NULL WHERE id = ? AND public_at IS NOT NULL",
    )
      .bind(...(on ? [schoolDay(c.env), param(c)] : [param(c)]))
      .run();
    if (res.meta.changes) {
      c.var.audit.push({ action: on ? "idea.publicized" : "idea.unpublicized", entityKind: "idea", entityId: param(c) });
    }
    return c.json({ ok: true });
  }),
);

/** Undo a hide. A named idea goes straight back; an anonymous one rejoins the
 *  next release. */
ideas.post(
  "/:id/restore",
  guarded(async (c) => {
    await requireModerator(c);
    const res = await c.env.DB.prepare(
      `UPDATE idea SET hidden_reason = NULL,
              status = CASE WHEN byline = 'named' OR live_on IS NOT NULL THEN 'live' ELSE 'approved' END,
              live_on = CASE WHEN byline = 'named' AND live_on IS NULL THEN ? ELSE live_on END
        WHERE id = ? AND status = 'hidden'`,
    )
      .bind(schoolDay(c.env), param(c))
      .run();
    if (res.meta.changes) c.var.audit.push({ action: "idea.restored", entityKind: "idea", entityId: param(c) });
    return c.json({ ok: true });
  }),
);

function closingDay(value: unknown): string {
  const s = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new IdeaError("Pick a closing date.");
  return s;
}

ideas.post(
  "/rounds",
  guarded(async (c) => {
    const auth = await requireModerator(c);
    const body = await json(c);
    const id = ulid();
    await c.env.DB.prepare(
      "INSERT INTO idea_round (id, question, closes_on, created_by, created_on) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, cleanText(body.question, QUESTION_MAX, "A question"), closingDay(body.closesOn), auth.userId, schoolDay(c.env))
      .run();
    c.var.audit.push({ action: "idea.round.saved", entityKind: "idea_round", entityId: id });
    return c.json({ id }, 201);
  }),
);

/** Change a round's closing date — how one is closed early or reopened. */
ideas.patch(
  "/rounds/:id",
  guarded(async (c) => {
    await requireModerator(c);
    const res = await c.env.DB.prepare("UPDATE idea_round SET closes_on = ? WHERE id = ?")
      .bind(closingDay((await json(c)).closesOn), param(c))
      .run();
    if (!res.meta.changes) return c.json({ error: "not_found" }, 404);
    c.var.audit.push({ action: "idea.round.saved", entityKind: "idea_round", entityId: param(c) });
    return c.json({ ok: true });
  }),
);

// ── System admin ────────────────────────────────────────────────────────────

ideas.get(
  "/groups",
  guarded(async (c) => {
    if (!requireAuth(c).isSystemAdmin) return c.json({ error: "forbidden" }, 403);
    return c.json({ groups: await genericGroups(c.env) });
  }),
);

/** PUT /ideas/settings { moderatorGroupId?, staffGroupId? } — null clears. */
ideas.put(
  "/settings",
  guarded(async (c) => {
    const auth = requireAuth(c);
    if (!auth.isSystemAdmin) return c.json({ error: "forbidden" }, 403);
    const body = await json(c);
    for (const [field, key] of [
      ["moderatorGroupId", IDEA_MODERATOR_SETTING],
      ["staffGroupId", IDEA_STAFF_SETTING],
    ] as const) {
      if (!(field in body)) continue;
      const groupId = body[field] ? String(body[field]) : "";
      if (groupId && !(await groupExists(c.env, groupId))) {
        return c.json({ error: "invalid", message: "No such group." }, 400);
      }
      await setSetting(c.env, key, groupId);
      c.var.audit.push({ action: "idea.roster.configured", entityKind: "setting", entityId: key, detail: { groupId: groupId || null } });
    }
    return c.json(await accessOf(c.env, auth));
  }),
);
