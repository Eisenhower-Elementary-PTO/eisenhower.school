// The on-site sales screen. Open to system admins and the seller roster, which
// grants this and nothing else in the store: no catalog edits, no online orders.

import { Hono, type Context } from "hono";
import type { StorePosSaleBody } from "@sd/shared";
import { formatMoney } from "@sd/shared";
import type { HonoEnv } from "../env.js";
import { getSetting, setSetting } from "../lib/db.js";
import { genericGroups, groupExists, rosterAdmits } from "../lib/rosterGate.js";
import { StoreError } from "../lib/store.js";
import { orderDto, sendOrderConfirmation } from "../lib/storeOrder.js";
import {
  SELLER_GROUP_SETTING,
  cancelCardSale,
  findSale,
  posCatalog,
  recentSales,
  recordSale,
  voidSale,
} from "../lib/storePos.js";
import { requireAuth } from "../middleware/session.js";

export const storePos = new Hono<HonoEnv>();

async function seller(c: Context<HonoEnv>) {
  const auth = requireAuth(c);
  return (await rosterAdmits(c.env, SELLER_GROUP_SETTING, auth)) ? auth : null;
}

/** Outside the gate: the app needs to know whether to show the Sell tab. */
storePos.get("/access", async (c) => c.json({ canSell: (await seller(c)) !== null }));

storePos.get("/sellers", async (c) => {
  if (!requireAuth(c).isSystemAdmin) return c.json({ error: "forbidden" }, 403);
  return c.json({
    groupId: (await getSetting(c.env, SELLER_GROUP_SETTING)) || null,
    groups: await genericGroups(c.env),
  });
});

storePos.put("/sellers", async (c) => {
  if (!requireAuth(c).isSystemAdmin) return c.json({ error: "forbidden" }, 403);
  const { groupId } = await c.req.json<{ groupId?: string | null }>();
  const next = String(groupId ?? "");
  if (next && !(await groupExists(c.env, next))) {
    return c.json({ error: "invalid", message: "That group no longer exists." }, 400);
  }
  await setSetting(c.env, SELLER_GROUP_SETTING, next);
  c.var.audit.push({ action: "store.sellers.configured", entityKind: "setting", entityId: next || null });
  return c.json({ ok: true });
});

storePos.get("/catalog", async (c) => {
  if (!(await seller(c))) return c.json({ error: "forbidden" }, 403);
  return c.json({ products: await posCatalog(c.env) });
});

storePos.get("/sales", async (c) => {
  const auth = await seller(c);
  if (!auth) return c.json({ error: "forbidden" }, 403);
  const rows = await recentSales(c.env, auth.isSystemAdmin ? null : auth.userId);
  return c.json({ sales: rows.map(orderDto) });
});

storePos.post("/sales", async (c) => {
  const auth = await seller(c);
  if (!auth) return c.json({ error: "forbidden" }, 403);
  try {
    const { row, created } = await recordSale(c.env, await c.req.json<StorePosSaleBody>(), auth.userId);
    // A card sale isn't one until the webhook says it was paid.
    if (created && row.status === "shipped") {
      // Deliberately not `store.order.paid`: a sales table would flood Slack.
      c.var.audit.push({
        action: "store.sale.recorded",
        entityKind: "store_order",
        entityId: row.id,
        detail: { total: formatMoney(row.total_cents, row.currency), method: row.payment_method },
      });
      if (row.email) c.executionCtx.waitUntil(sendOrderConfirmation(c.env, row));
    }
    const checkoutUrl = row.status === "awaiting_payment" ? row.pos_checkout_url : null;
    return c.json({ sale: orderDto(row), checkoutUrl }, created ? 201 : 200);
  } catch (err) {
    if (err instanceof StoreError) return c.json({ error: "invalid", message: err.message }, 409);
    throw err;
  }
});

/** Polled while the buyer pays. */
storePos.get("/sales/:id", async (c) => {
  const auth = await seller(c);
  if (!auth) return c.json({ error: "forbidden" }, 403);
  const row = await findSale(c.env, c.req.param("id"), auth.isSystemAdmin ? null : auth.userId);
  if (!row) return c.json({ error: "not_found" }, 404);
  return c.json({ sale: orderDto(row) });
});

storePos.post("/sales/:id/cancel", async (c) => {
  const auth = await seller(c);
  if (!auth) return c.json({ error: "forbidden" }, 403);
  const row = await findSale(c.env, c.req.param("id"), auth.isSystemAdmin ? null : auth.userId);
  if (!row) return c.json({ error: "not_found" }, 404);
  if (!(await cancelCardSale(c.env, row))) {
    return c.json({ error: "invalid", message: "Couldn't cancel. They may have just paid." }, 409);
  }
  return c.json({ ok: true });
});

storePos.post("/sales/:id/void", async (c) => {
  const auth = await seller(c);
  if (!auth) return c.json({ error: "forbidden" }, 403);
  const id = c.req.param("id");
  if (!(await voidSale(c.env, id, auth.isSystemAdmin ? null : auth.userId))) {
    return c.json({ error: "invalid", message: "That sale can't be undone." }, 409);
  }
  c.var.audit.push({ action: "store.sale.voided", entityKind: "store_order", entityId: id });
  return c.json({ ok: true });
});
