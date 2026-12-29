// Sales made in person. The goods and the money change hands on the spot, so a
// cash, check or Venmo sale is born complete: paid, handed out, nothing for
// Printful. For Venmo that is the seller's word: nothing here can see it.
// A card sale waits in `awaiting_payment`, holding its stock, until the Stripe
// webhook says the buyer paid on their own phone.
//
// Prices are read from `store_product`, as online. The screen sends the total it
// showed only so a price changed since it loaded is refused, not silently used.

import type { StorePosProductDTO, StorePosSaleBody, StoreLineDTO } from "@sd/shared";
import type { Env } from "../env.js";
import { sha256 } from "./crypto.js";
import { ulid } from "./ids.js";
import { StoreError, listProducts, priceCart, productDto } from "./store.js";
import { createCheckoutSession, expireCheckoutSession } from "./stripe.js";
import { orderById, orderStatusToken, type StoreOrderRow } from "./storeOrder.js";
import { abandonOrder, releaseAbandonedStock } from "./storeStock.js";
import { nowIso } from "./time.js";

/** Who may sell, besides system admins. */
export const SELLER_GROUP_SETTING = "store_seller_group_id";

/** Every on-hand product, published or not: the table can sell what the web
 *  doesn't list yet. */
export async function posCatalog(env: Env): Promise<StorePosProductDTO[]> {
  const rows = await listProducts(env, false);
  return rows
    .filter((r) => r.kind === "stock")
    .map((r) => {
      const p = productDto(r);
      return {
        id: p.id,
        title: p.title,
        imageUrl: p.imageUrl,
        variants: p.variants.map((v) => ({
          id: v.id,
          label: v.label,
          priceCents: v.priceCents,
          stock: v.stock,
        })),
      };
    });
}

export async function recordSale(
  env: Env,
  body: StorePosSaleBody,
  sellerId: string,
): Promise<{ row: StoreOrderRow; created: boolean }> {
  const method = body.method;
  if (method !== "cash" && method !== "check" && method !== "venmo" && method !== "card") {
    throw new StoreError("Choose how they're paying.");
  }
  const card = method === "card";
  const attempt = String(body.clientKey ?? "").slice(0, 80);
  // Per method, so an open card payment is never mistaken for a cash sale.
  const clientKey = `${method}:${attempt}`;
  if (!attempt) throw new StoreError("Reload the page and try again.");
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 120);
  if (email && !email.includes("@")) throw new StoreError("That email address doesn't look right.");

  const existing = () =>
    env.DB.prepare("SELECT id FROM store_order WHERE client_key = ?")
      .bind(clientKey)
      .first<{ id: string }>();
  const earlier = await existing();
  if (earlier) return { row: (await orderById(env, earlier.id))!, created: false };

  const cart = await priceCart(env, body.items, { includeUnpublished: true });
  if (cart.printful.length) throw new StoreError("Only on-hand items can be sold in person.");
  if (cart.subtotalCents !== body.expectedTotalCents) {
    throw new StoreError("A price changed. Reload and check the total.");
  }

  const orderId = ulid();
  const token = await orderStatusToken(env, orderId);
  if (!token) throw new StoreError("The store is not fully configured.");
  const now = nowIso();
  const held = new Map<string, number>();
  for (const l of cart.lines as StoreLineDTO[]) held.set(l.variantId, (held.get(l.variantId) ?? 0) + l.quantity);

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO store_order
           (id, email, status, status_token_hash, cart_json, shipping_address_json,
            shipping_label, subtotal_cents, shipping_cents, total_cents, currency,
            paid_at, shipped_at, handed_out_at, created_at, updated_at,
            needs_printful, has_handout, channel, payment_method, sold_by, client_key)
         VALUES (?1,?2,?11,?3,?4,?5,'In person',?6,0,?6,'usd',
                 ?12,?12,?12,?7,?7, 0,1,'pos',?8,?9,?10)`,
      ).bind(
        orderId,
        email,
        await sha256(token),
        JSON.stringify(cart.lines),
        JSON.stringify({ name: "", line1: "", city: "", state: "", postalCode: "", country: "US" }),
        cart.subtotalCents,
        now,
        method,
        sellerId,
        clientKey,
        card ? "awaiting_payment" : "shipped",
        card ? null : now,
      ),
      // Kept as reservations so a voided sale returns stock the same way an
      // abandoned checkout does.
      ...[...held].flatMap(([variantId, quantity]) => [
        env.DB.prepare("UPDATE store_stock SET quantity = quantity - ?, updated_at = ? WHERE variant_id = ?")
          .bind(quantity, now, variantId),
        env.DB.prepare("INSERT INTO store_reservation (order_id, variant_id, quantity) VALUES (?,?,?)")
          .bind(orderId, variantId, quantity),
      ]),
    ]);
  } catch (err) {
    const message = String(err);
    if (message.includes("CHECK constraint")) {
      throw new StoreError("Something just sold out. Reload and check the counts.");
    }
    // Two taps raced; the other one recorded it.
    const raced = message.includes("UNIQUE") ? await existing() : null;
    if (raced) return { row: (await orderById(env, raced.id))!, created: false };
    throw err;
  }
  if (card) await openCardPayment(env, orderId, token, email, cart.lines);
  return { row: (await orderById(env, orderId))!, created: true };
}

async function openCardPayment(
  env: Env,
  orderId: string,
  token: string,
  email: string,
  lines: StoreLineDTO[],
): Promise<void> {
  const session = await createCheckoutSession(env, {
    orderId,
    email: email || null,
    lines: lines.map((l) => ({
      name: `${l.title} — ${l.variantLabel}`,
      imageUrl: l.imageUrl,
      unitPriceCents: l.unitPriceCents,
      quantity: l.quantity,
    })),
    shippingLabel: "",
    shippingCents: 0,
    currency: "usd",
    shipTo: null,
    cardOnly: true,
    // Stripe's minimum; held stock should not wait longer.
    expiresAt: Math.floor(Date.now() / 1000) + 31 * 60,
    successUrl: `${env.STORE_URL}/o/${token}`,
    cancelUrl: `${env.STORE_URL}/`,
  });
  if (!session.ok) {
    await dropSale(env, orderId);
    throw new StoreError("Card payments aren't available. Take cash or check.");
  }
  await env.DB.prepare(
    "UPDATE store_order SET stripe_session_id = ?, pos_checkout_url = ?, updated_at = ? WHERE id = ?",
  )
    .bind(session.value.id, session.value.url, nowIso(), orderId)
    .run();
}

/** Give back an unpaid sale's stock, and free its key for another try. */
async function dropSale(env: Env, orderId: string): Promise<void> {
  await abandonOrder(env, orderId);
  await env.DB.prepare("UPDATE store_order SET client_key = NULL WHERE id = ? AND status = 'abandoned'")
    .bind(orderId)
    .run();
}

/** One in-person sale, if this caller may see it. */
export async function findSale(
  env: Env,
  orderId: string,
  sellerId: string | null,
): Promise<StoreOrderRow | null> {
  const found = await env.DB.prepare(
    "SELECT id FROM store_order WHERE id = ?1 AND channel = 'pos' AND (?2 IS NULL OR sold_by = ?2)",
  )
    .bind(orderId, sellerId)
    .first<{ id: string }>();
  return found ? orderById(env, found.id) : null;
}

/** Stop waiting for a card payment. Stripe is closed first, so the buyer can't
 *  pay for something already put back on the table. */
export async function cancelCardSale(env: Env, row: StoreOrderRow): Promise<boolean> {
  if (row.status !== "awaiting_payment") return row.status === "abandoned";
  if (row.stripe_session_id && !(await expireCheckoutSession(env, row.stripe_session_id))) return false;
  await dropSale(env, row.id);
  return true;
}

/** Sales from the last day, newest first. A seller sees their own. */
export async function recentSales(env: Env, sellerId: string | null): Promise<StoreOrderRow[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const res = await env.DB.prepare(
    `SELECT id FROM store_order
      WHERE channel = 'pos' AND status = 'shipped' AND voided_at IS NULL AND created_at > ?1 AND (?2 IS NULL OR sold_by = ?2)
      ORDER BY created_at DESC LIMIT 100`,
  )
    .bind(since, sellerId)
    .all<{ id: string }>();
  const rows = await Promise.all(res.results.map((r) => orderById(env, r.id)));
  return rows.filter((r): r is StoreOrderRow => r !== null);
}

/** Undo a sale rung up by mistake, returning its stock. */
export async function voidSale(env: Env, orderId: string, sellerId: string | null): Promise<boolean> {
  const now = nowIso();
  const res = await env.DB.prepare(
    `UPDATE store_order SET status = 'abandoned', voided_at = ?1, updated_at = ?1
      WHERE id = ?2 AND channel = 'pos' AND status = 'shipped' AND voided_at IS NULL
        -- A card sale needs refunding in Stripe, which only an admin can do.
        AND (?3 IS NULL OR (sold_by = ?3 AND payment_method <> 'card'))`,
  )
    .bind(now, orderId, sellerId)
    .run();
  if (!res.meta?.changes) return false;
  await releaseAbandonedStock(env);
  return true;
}
