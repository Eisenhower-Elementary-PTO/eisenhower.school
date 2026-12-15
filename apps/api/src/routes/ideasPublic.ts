// The read-only public list (invariant 38). No session by design, and no write:
// only ideas a moderator has put there, through `publicIdeaOf`.

import { Hono } from "hono";
import type { HonoEnv } from "../env.js";
import { loadPublicBoard } from "../lib/ideas.js";

export const ideasPublic = new Hono<HonoEnv>();

ideasPublic.get("/board", async (c) => c.json(await loadPublicBoard(c.env)));
