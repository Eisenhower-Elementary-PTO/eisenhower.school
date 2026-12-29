// Stock held by checkouts that never paid.

import type { Env } from "../env.js";
import { nowIso } from "./time.js";

/** Return whatever abandoned orders still hold. One batch, and the rows it
 *  counts are the rows it deletes, so running it twice returns nothing twice. */
export async function releaseAbandonedStock(env: Env): Promise<void> {
  const ABANDONED = `SELECT r.variant_id FROM store_reservation r
     JOIN store_order o ON o.id = r.order_id WHERE o.status = 'abandoned'`;
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE store_stock SET quantity = quantity + (
         SELECT SUM(r.quantity) FROM store_reservation r
           JOIN store_order o ON o.id = r.order_id
          WHERE r.variant_id = store_stock.variant_id AND o.status = 'abandoned')
       WHERE variant_id IN (${ABANDONED})`,
    ),
    env.DB.prepare(
      `DELETE FROM store_reservation
        WHERE order_id IN (SELECT id FROM store_order WHERE status = 'abandoned')`,
    ),
  ]);
}

export async function abandonOrder(env: Env, orderId: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE store_order SET status = 'abandoned', updated_at = ?
      WHERE id = ? AND status = 'awaiting_payment'`,
  )
    .bind(nowIso(), orderId)
    .run();
  await releaseAbandonedStock(env);
}

