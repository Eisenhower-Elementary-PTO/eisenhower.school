// Ideas (invariant 38): the promise made to an anonymous author, and the gates.
//
// Behavioural where it matters: the fake D1 records every statement with its
// binds, so "nothing written identifies the author" is checked against what
// would actually reach the database.

import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AuthContext, HonoEnv } from "../src/env.js";
import type { AuditDraft } from "../src/lib/audit.js";
import { ideas } from "../src/routes/ideas.js";
import { ideasPublic } from "../src/routes/ideasPublic.js";
import { UnauthorizedError } from "../src/middleware/session.js";

interface Stmt {
  sql: string;
  binds: unknown[];
}

interface World {
  staff?: boolean;
  moderator?: boolean;
  rows?: Record<string, unknown>[];
  pending?: number;
  namedToday?: number;
}

function testEnv(log: Stmt[], world: World): HonoEnv["Bindings"] {
  const mk = (sql: string, binds: unknown[] = []) => ({
    bind: (...b: unknown[]) => mk(sql, b),
    async first() {
      if (sql.includes("FROM setting")) return { value: binds[0] };
      if (sql.includes("FROM grp")) return { id: binds[0], name: "G" };
      if (sql.includes("FROM membership m")) {
        const on = binds[0] === "ideas_staff_group_id" ? world.staff : world.moderator;
        return on ? { ok: 1 } : null;
      }
      if (sql.includes("status = 'pending'")) return { n: world.pending ?? 0 };
      if (sql.includes("FROM audit_log")) return { n: world.namedToday ?? 0 };
      if (sql.includes("FROM idea i")) return world.rows?.[0] ?? null;
      return null;
    },
    async all() {
      if (sql.includes("FROM idea i")) return { results: world.rows ?? [] };
      if (sql.includes("FROM control c")) {
        return { results: [{ id: "01ME", first_name: "Dana", last_name: "R", last_name_visibility: "full", first_controller: 1 }] };
      }
      return { results: [] };
    },
    async run() {
      log.push({ sql, binds });
      return { meta: { changes: 1 } };
    },
  });
  return {
    DB: { prepare: (sql: string) => mk(sql), batch: async () => [] },
    SCHOOL_TIMEZONE: "America/Chicago",
  } as unknown as HonoEnv["Bindings"];
}

const MEMBER: AuthContext = {
  userId: "01TEACHER",
  realUserId: "01TEACHER",
  email: "teacher@eisenhower.edu",
  isSystemAdmin: false,
  sessionId: "01SESSION",
  activePersonId: null,
  isMasquerading: false,
  isApproved: true,
};

function appWith(audit: AuditDraft[], auth: AuthContext | null = MEMBER) {
  const app = new Hono<HonoEnv>();
  app.use("*", async (c, next) => {
    c.set("audit", audit);
    if (auth) c.set("auth", auth);
    await next();
  });
  app.route("/ideas", ideas);
  app.onError((err, c) => (err instanceof UnauthorizedError ? c.json({ error: "unauthorized" }, 401) : c.json({ error: String(err) }, 500)));
  return app;
}

async function call(method: string, path: string, body: unknown, world: World, auth: AuthContext | null = MEMBER) {
  const log: Stmt[] = [];
  const audit: AuditDraft[] = [];
  const res = await appWith(audit, auth).request(
    path,
    {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    },
    testEnv(log, world),
  );
  return { res, log, audit };
}

describe("an anonymous idea leaves no trace of its author", () => {
  it("writes no author, no audit draft, and only a day", async () => {
    const { res, log, audit } = await call("POST", "/ideas", { body: "What if…", anonymous: true }, { staff: true });
    expect(res.status).toBe(201);
    expect(audit).toEqual([]);
    expect(log).toHaveLength(1);
    const { sql, binds } = log[0]!;
    expect(sql).toContain("INSERT INTO idea (rowid,");
    expect(binds).not.toContain(MEMBER.userId);
    expect(binds).not.toContain(MEMBER.email);
    // No timestamp finer than a day.
    expect(binds.filter((b) => typeof b === "string" && /T\d\d:/.test(b))).toEqual([]);
    const body = (await res.json()) as { id: string; receipt: string; status: string };
    expect(body.status).toBe("pending");
    expect(body.id).toMatch(/^[0-9a-f]{32}$/);
    // The device keeps the receipt; the database keeps only its hash.
    expect(binds).not.toContain(body.receipt);
  });

  it("gives rows an order unrelated to posting order", async () => {
    const rowids: number[] = [];
    for (let i = 0; i < 12; i++) {
      const { log } = await call("POST", "/ideas", { body: "x", anonymous: true }, { staff: true });
      rowids.push(log[0]!.binds[0] as number);
    }
    expect(rowids.every((r) => Number.isSafeInteger(r) && r > 0)).toBe(true);
    expect(rowids).not.toEqual([...rowids].sort((a, b) => a - b));
  });

  it("is refused off the roster, never posted under a name instead", async () => {
    for (const auth of [MEMBER, { ...MEMBER, isSystemAdmin: true }]) {
      const { res, log } = await call("POST", "/ideas", { body: "x", anonymous: true }, {}, auth);
      expect(res.status).toBe(403);
      expect(log).toEqual([]);
    }
  });

  it("has a queue cap in place of a per-person count", async () => {
    const { res, log } = await call("POST", "/ideas", { body: "x", anonymous: true }, { staff: true, pending: 50 });
    expect(res.status).toBe(429);
    expect(log).toEqual([]);
  });
});

describe("named ideas", () => {
  it("go live and are logged", async () => {
    const { res, log, audit } = await call("POST", "/ideas", { body: "x", signAs: "01ME" }, {});
    expect(res.status).toBe(201);
    expect(log[0]!.binds).toContain(MEMBER.userId);
    expect(audit.map((a) => a.action)).toEqual(["idea.posted"]);
  });

  it("cannot be posted unsigned", async () => {
    const { res, log } = await call("POST", "/ideas", { body: "x" }, {});
    expect(res.status).toBe(400);
    expect(log).toEqual([]);
  });

  it("are signed only with one of the caller's own adults", async () => {
    const own = await call("POST", "/ideas", { body: "x", signAs: "01ME" }, {});
    expect(own.log[0]!.binds).toContain("01ME");
    const other = await call("POST", "/ideas", { body: "x", signAs: "01SOMEONE" }, {});
    expect(other.res.status).toBe(403);
    expect(other.log).toEqual([]);
    // An anonymous idea takes no signature even if one is sent.
    const anon = await call("POST", "/ideas", { body: "x", anonymous: true, signAs: "01ME" }, { staff: true });
    expect(anon.log[0]!.binds).not.toContain("01ME");
  });

  it("refuse a form-style content type", async () => {
    const res = await appWith([]).request(
      "/ideas",
      { method: "POST", body: "{}", headers: { "content-type": "text/plain;x=application/json" } },
      testEnv([], {}),
    );
    expect(res.status).toBe(400);
  });

  it("are limited per day and by length", async () => {
    expect((await call("POST", "/ideas", { body: "x", signAs: "01ME" }, { namedToday: 3 })).res.status).toBe(429);
    expect((await call("POST", "/ideas", { body: "x".repeat(281), signAs: "01ME" }, {})).res.status).toBe(400);
  });
});

describe("what is served", () => {
  it("never includes the author id or the receipt hash", async () => {
    const row = {
      id: "i1", round_id: null, body: "b", byline: "named", author_user_id: "01OTHER", author_person_id: "01P", status: "live", live_on: "2026-12-14",
      hidden_reason: "private note", receipt_hash: "abc", votes: 2, you_voted: 0,
    };
    const { res } = await call("GET", "/ideas/board", undefined, { rows: [row] });
    const { ideas: list } = (await res.json()) as { ideas: Record<string, unknown>[] };
    expect(Object.keys(list[0]!).sort()).toEqual(
      ["authorName", "authorRole", "body", "byline", "hiddenReason", "id", "isPublic", "roundId", "sharedOn", "status", "votes", "youVoted", "yours"],
    );
    // A moderator's note is for the author.
    expect(list[0]!.hiddenReason).toBeNull();
  });
});

const MODERATOR_ROUTES: Array<[string, string]> = [
  ["GET", "/ideas/queue"],
  ["POST", "/ideas/i1/approve"],
  ["POST", "/ideas/release"],
  ["POST", "/ideas/i1/hide"],
  ["POST", "/ideas/i1/public"],
  ["POST", "/ideas/i1/restore"],
  ["POST", "/ideas/rounds"],
  ["PATCH", "/ideas/rounds/r1"],
];
const WRITES: Array<[string, string]> = [
  ["POST", "/ideas"],
  ["DELETE", "/ideas/i1"],
  ["PUT", "/ideas/i1/vote"],
  ["DELETE", "/ideas/i1/vote"],
  ...MODERATOR_ROUTES.slice(1),
];

describe("gates", () => {
  const body = (m: string) => (m === "GET" ? undefined : {});

  it("need a session", async () => {
    for (const [m, p] of [...WRITES, ["GET", "/ideas/board"], ["POST", "/ideas/mine"]] as const) {
      expect((await call(m, p, body(m), {}, null)).res.status, `${m} ${p}`).toBe(401);
    }
  });

  it("keep moderator routes to moderators", async () => {
    for (const [m, p] of MODERATOR_ROUTES) {
      const { res, log } = await call(m, p, body(m), { staff: true });
      expect(res.status, `${m} ${p}`).toBe(403);
      expect(log).toEqual([]);
    }
  });

  it("refuse every write under masquerade", async () => {
    const masq = { ...MEMBER, isMasquerading: true, realUserId: "01ADMIN" };
    for (const [m, p] of WRITES) {
      const { res, log } = await call(m, p, body(m), { staff: true, moderator: true }, masq);
      expect(res.status, `${m} ${p}`).toBe(403);
      expect(log).toEqual([]);
    }
  });

  it("keep the board from an account with no access", async () => {
    const pending = { ...MEMBER, isApproved: false };
    expect((await call("GET", "/ideas/board", undefined, {}, pending)).res.status).toBe(403);
    // A teacher on the roster gets in without the directory's approval.
    expect((await call("GET", "/ideas/board", undefined, { staff: true }, pending)).res.status).toBe(200);
  });

  it("leave rosters and settings to system admins", async () => {
    expect((await call("GET", "/ideas/groups", undefined, { moderator: true })).res.status).toBe(403);
    expect((await call("PUT", "/ideas/settings", {}, { moderator: true })).res.status).toBe(403);
  });
});

describe("the public list", () => {
  it("serves no name, account or date, without a session", async () => {
    const seen: string[] = [];
    const row = {
      id: "i1", round_id: null, body: "b", byline: "named", votes: 2,
      author_user_id: "01OTHER", author_person_id: "01P", live_on: "2026-12-14", public_at: "2026-12-14",
      hidden_reason: "note", receipt_hash: "abc",
    };
    const env = {
      DB: {
        prepare: (sql: string) => {
          seen.push(sql);
          return { all: async () => ({ results: sql.includes("FROM idea i") ? [row] : [] }) };
        },
      },
      SCHOOL_TIMEZONE: "America/Chicago",
    } as unknown as HonoEnv["Bindings"];
    const app = new Hono<HonoEnv>();
    app.route("/ideas-public", ideasPublic);
    const res = await app.request("/ideas-public/board", {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ideas: Record<string, unknown>[] };
    expect(Object.keys(body.ideas[0]!).sort()).toEqual(["authorRole", "body", "byline", "id", "roundId", "votes"]);
    // Both halves of the gate are in the statement itself.
    expect(seen[0]).toContain("i.status = 'live' AND i.public_at IS NOT NULL");
  });
});
