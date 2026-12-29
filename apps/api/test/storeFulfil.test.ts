// What leaves for the vendors: Stripe's endpoint, and whether Printful is told
// to make (and bill for) an order. Both failed silently or expensively before.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env.js";
import { clientKey } from "../src/routes/storePublic.js";
import { flagPrintfulProblem, submitOrder } from "../src/lib/storeOrder.js";
import { createCheckoutSession } from "../src/lib/stripe.js";

afterEach(() => vi.unstubAllGlobals());

/** Records every vendor call and answers from `reply`. */
function stubFetch(reply: (method: string, url: string) => { status?: number; body: unknown }) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    const { status = 200, body } = reply(method, url);
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

/** One order, and enough D1 to submit it. */
function env(session: string) {
  const order: Record<string, unknown> = {
    id: "01ORDER",
    status: "paid",
    email: "buyer@example.com",
    stripe_session_id: session,
    submit_attempts: 1,
    total_cents: 2400,
    cart_json: JSON.stringify([{ variantId: "v1", quantity: 1 }]),
    shipping_address_json: "{}",
  };
  const catalog = { id: "p1", variants_json: JSON.stringify([{ id: "v1", printfulSyncVariantId: "9" }]) };
  const writes: { sql: string; binds: unknown[] }[] = [];
  const DB = {
    prepare(sql: string) {
      let binds: unknown[] = [];
      const self = {
        bind: (...args: unknown[]) => ((binds = args), self),
        run: async () => (writes.push({ sql, binds }), { meta: { changes: 1 } }),
        first: async () => order,
        all: async () => ({ results: [catalog] }),
      };
      return self;
    },
  };
  return { env: { DB, PRINTFUL_API_KEY: "k" } as unknown as Env, writes };
}

const missing = { status: 404, body: { result: "Not found" } };
const ok = (status: string) => ({ body: { result: { id: 55, status } } });

describe("Stripe Checkout", () => {
  it("posts to Stripe's sessions endpoint", async () => {
    const calls = stubFetch(() => ({ body: { id: "cs_1", url: "https://checkout.example" } }));
    await createCheckoutSession({ STRIPE_SECRET_KEY: "sk_test_x" } as Env, {
      orderId: "01ORDER",
      email: "buyer@example.com",
      lines: [],
      shippingLabel: "Standard",
      shippingCents: 500,
      currency: "usd",
      shipTo: { name: "n", line1: "l", line2: null, city: "c", state: "MN", postalCode: "55305", country: "US" },
      expiresAt: null,
      successUrl: "https://s",
      cancelUrl: "https://c",
    });
    expect(calls).toEqual(["POST https://api.stripe.com/v1/checkout/sessions"]);
  });
});

describe("submitting to Printful", () => {
  it("leaves a test payment as an unbilled draft", async () => {
    const calls = stubFetch((method) => (method === "GET" ? missing : ok("draft")));
    await submitOrder(env("cs_test_1").env, "01ORDER");
    expect(calls).toEqual([
      "GET https://api.printful.com/orders/@01ORDER",
      "POST https://api.printful.com/orders",
    ]);
  });

  it("confirms a live payment", async () => {
    const calls = stubFetch((method) => (method === "GET" ? missing : ok("pending")));
    await submitOrder(env("cs_live_1").env, "01ORDER");
    expect(calls[1]).toBe("POST https://api.printful.com/orders?confirm=1");
  });

  it("adopts an order Printful already has instead of creating it again", async () => {
    const calls = stubFetch(() => ok("pending"));
    const e = env("cs_live_1");
    await submitOrder(e.env, "01ORDER");
    expect(calls).toHaveLength(1);
    expect(e.writes.some((w) => w.sql.includes("status = 'submitted'"))).toBe(true);
  });

  it("creates nothing when it cannot ask whether the order exists", async () => {
    const calls = stubFetch(() => ({ status: 500, body: { result: "down" } }));
    await submitOrder(env("cs_live_1").env, "01ORDER");
    expect(calls).toHaveLength(1);
  });

  it("does not spend an attempt on a rate limit", async () => {
    stubFetch(() => ({ status: 429, body: { result: "slow down" } }));
    const e = env("cs_live_1");
    await submitOrder(e.env, "01ORDER");
    const last = e.writes.at(-1)!;
    expect(last.binds.slice(0, 3)).toEqual(["paid", "429: slow down", 0]);
  });
});

describe("trouble at Printful", () => {
  it("only moves a submitted order, and alerts through the caller", async () => {
    const e = env("cs_live_1");
    const drafts: unknown[] = [];
    await flagPrintfulProblem(e.env, "55", "on hold", (d) => drafts.push(d));
    expect(e.writes[0]!.sql).toContain("status = 'submitted'");
    expect(drafts).toMatchObject([{ notify: { problem: "on hold", totalCents: 2400 } }]);
  });
});

describe("rate limit key", () => {
  it("groups an IPv6 household by its /64 and leaves IPv4 whole", () => {
    expect(clientKey("2001:db8:1:2:aaaa::1")).toBe(clientKey("2001:db8:1:2::9"));
    expect(clientKey("203.0.113.7")).toBe("203.0.113.7");
  });
});
