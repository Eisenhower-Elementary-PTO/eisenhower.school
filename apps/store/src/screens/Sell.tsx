// Ring up a sale at a table: tap items, take the money, done. Stock drops as
// the sale is recorded. Built for a phone held in one hand.
//
// English-only by convention, like the admin screens.

import { useCallback, useEffect, useState } from "react";
import { AppShell, BottomNav } from "../components/AppShell.js";
import { AdminTabs } from "../components/AdminTabs.js";
import { DesktopShell } from "../components/DesktopShell.js";
import { Btn } from "../components/atoms.js";
import { ScreenHeader } from "../components/parts.js";
import { useIsDesktop } from "../lib/useIsDesktop.js";
import { useSession } from "../lib/session.js";
import { api, errorMessage, money } from "../lib/api.js";
import { formatClock, paymentQrSvg } from "@sd/shared";
import type { StoreOrderDTO, StorePaymentMethod, StorePosProductDTO } from "@sd/shared";

type Variant = StorePosProductDTO["variants"][number];
interface TicketLine {
  product: string;
  variant: Variant;
  quantity: number;
}

/** The PTO's Venmo business profile. */
const VENMO_USERNAME = "EisenhowerPTO";

/** Venmo can't tell us a payment arrived, so the seller does. The amount in the
 *  link is a convenience Venmo doesn't document; the total is shown regardless. */
function VenmoPayment({
  total,
  busy,
  error,
  onReceived,
  onCancel,
}: {
  total: number;
  busy: boolean;
  error: string | null;
  onReceived: () => void;
  onCancel: () => void;
}) {
  const url = `https://venmo.com/${VENMO_USERNAME}?txn=pay&amount=${(total / 100).toFixed(2)}&note=${encodeURIComponent("Eisenhower PTO store")}`;
  return (
    <div style={{ padding: "14px 20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
      <div style={{ fontSize: 28, fontWeight: 800 }}>{money(total)}</div>
      <p className="sd-lead">
        Buyer scans this and pays <strong>@{VENMO_USERNAME}</strong> {money(total)}.
      </p>
      <div
        role="img"
        aria-label="Venmo QR code"
        style={{ width: "min(300px, 100%)", background: "#fff", borderRadius: "var(--r-sm)", overflow: "hidden", lineHeight: 0 }}
        dangerouslySetInnerHTML={{ __html: paymentQrSvg(url) }}
      />
      <p className="sd-meta">Check that the payment went through before you press Received.</p>
      {error && <p className="sd-lead" style={{ color: "var(--warn)" }}>{error}</p>}
      <Btn kind="primary" block disabled={busy} onClick={onReceived}>Received</Btn>
      <Btn kind="ghost" disabled={busy} onClick={onCancel}>Cancel</Btn>
    </div>
  );
}

/** The QR code, watched until the buyer has paid or the seller gives up. */
function CardPayment({
  sale,
  url,
  onPaid,
  onClosed,
}: {
  sale: StoreOrderDTO;
  url: string;
  onPaid: (sale: StoreOrderDTO) => void;
  onClosed: (message: string | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    const timer = window.setInterval(() => {
      void api
        .posSaleStatus(sale.id)
        .then(({ sale: now }) => {
          if (stopped || now.status === "awaiting_payment") return;
          stopped = true;
          if (now.status === "abandoned") onClosed("The payment expired. Nothing was charged.");
          else onPaid(now);
        })
        // A dropped connection: keep asking.
        .catch(() => {});
    }, 2500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [sale.id, onPaid, onClosed]);

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.cancelSale(sale.id);
      onClosed(null);
    } catch (err) {
      setError(errorMessage(err, "Couldn't cancel."));
      setBusy(false);
    }
  };

  return (
    <div style={{ padding: "14px 20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
      <div style={{ fontSize: 28, fontWeight: 800 }}>{money(sale.totalCents)}</div>
      <p className="sd-lead">Ask the buyer to scan this with their phone's camera.</p>
      <div
        role="img"
        aria-label="Payment QR code"
        style={{ width: "min(320px, 100%)", background: "#fff", borderRadius: "var(--r-sm)", overflow: "hidden", lineHeight: 0 }}
        dangerouslySetInnerHTML={{ __html: paymentQrSvg(url) }}
      />
      <p className="sd-meta" role="status">Waiting for payment… don't hand over the items yet.</p>
      {error && <p className="sd-lead" style={{ color: "var(--warn)" }}>{error}</p>}
      <Btn kind="ghost" disabled={busy} onClick={() => void cancel()}>Cancel</Btn>
    </div>
  );
}

function SellerSettings() {
  const [state, setState] = useState<Awaited<ReturnType<typeof api.sellers>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.sellers().then(setState).catch(() => setError("Couldn't load the groups."));
  }, []);

  const choose = async (groupId: string) => {
    setError(null);
    try {
      await api.setSellers(groupId || null);
      setState((s) => (s ? { ...s, groupId: groupId || null } : s));
    } catch (err) {
      setError(errorMessage(err, "That didn't save."));
    }
  };

  return (
    <div className="sd-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
      <label className="sd-label" htmlFor="sellers">Who else can sell</label>
      <select id="sellers" className="sd-input" value={state?.groupId ?? ""} disabled={!state} onChange={(e) => void choose(e.target.value)}>
        <option value="">Only system admins</option>
        {state?.groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name} ({g.memberCount})
          </option>
        ))}
      </select>
      <div className="sd-meta">
        Members of this directory group can use this screen, and nothing else in store admin. Create the group in the
        Directory app.
      </div>
      {error && <div className="sd-meta" style={{ color: "var(--warn)" }}>{error}</div>}
    </div>
  );
}

function Body() {
  const { me } = useSession();
  const [products, setProducts] = useState<StorePosProductDTO[] | null>(null);
  const [sales, setSales] = useState<StoreOrderDTO[]>([]);
  const [ticket, setTicket] = useState<TicketLine[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [received, setReceived] = useState("");
  // Stays the same if a charge is retried, so it can't be recorded twice.
  const [clientKey, setClientKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<StoreOrderDTO | null>(null);
  const [paying, setPaying] = useState<{ sale: StoreOrderDTO; url: string } | null>(null);
  const [venmo, setVenmo] = useState(false);

  const load = useCallback(async () => {
    try {
      const [catalog, recent] = await Promise.all([api.posCatalog(), api.posSales()]);
      setProducts(catalog.products);
      setSales(recent.sales);
      // Pick up any price that changed since the items were tapped.
      const fresh = new Map(catalog.products.flatMap((p) => p.variants).map((v) => [v.id, v]));
      setTicket((lines) =>
        lines.flatMap((l) => {
          const variant = fresh.get(l.variant.id);
          return variant ? [{ ...l, variant }] : [];
        }),
      );
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the items."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const total = ticket.reduce((n, l) => n + l.variant.priceCents * l.quantity, 0);
  const inTicket = (variantId: string) => ticket.find((l) => l.variant.id === variantId)?.quantity ?? 0;

  const change = (product: string, variant: Variant, by: number) => {
    setDone(null);
    setError(null);
    setClientKey(crypto.randomUUID());
    setTicket((lines) => {
      const next = (lines.find((l) => l.variant.id === variant.id)?.quantity ?? 0) + by;
      if (variant.stock !== null && next > variant.stock) return lines;
      if (next <= 0) return lines.filter((l) => l.variant.id !== variant.id);
      return lines.some((l) => l.variant.id === variant.id)
        ? lines.map((l) => (l.variant.id === variant.id ? { ...l, quantity: next } : l))
        : [...lines, { product, variant, quantity: next }];
    });
  };

  const complete = useCallback(
    (sale: StoreOrderDTO) => {
      setPaying(null);
      setVenmo(false);
      setDone(sale);
      setTicket([]);
      setEmail("");
      setReceived("");
      setOpen(null);
      setClientKey(crypto.randomUUID());
      void load();
    },
    [load],
  );
  // Keeps the ticket, so they can pay another way.
  const closePayment = useCallback(
    (message: string | null) => {
      setPaying(null);
      setError(message);
      setClientKey(crypto.randomUUID());
      void load();
    },
    [load],
  );

  const charge = async (method: StorePaymentMethod) => {
    setBusy(true);
    setError(null);
    try {
      const { sale, checkoutUrl } = await api.posSale({
        items: ticket.map((l) => ({ variantId: l.variant.id, quantity: l.quantity })),
        method,
        email: email.trim() || undefined,
        expectedTotalCents: total,
        clientKey,
      });
      if (checkoutUrl) setPaying({ sale, url: checkoutUrl });
      else complete(sale);
    } catch (err) {
      setError(errorMessage(err, "Not recorded. Check the connection and try again."));
      void load();
    } finally {
      setBusy(false);
    }
  };

  const undo = async (sale: StoreOrderDTO) => {
    const refund =
      sale.paymentMethod === "card"
        ? "Refund it in Stripe: this does not."
        : sale.paymentMethod === "venmo"
          ? "Refund it in Venmo: this does not."
          : "Give the money back.";
    if (!window.confirm(`Undo the ${money(sale.totalCents)} ${sale.paymentMethod} sale? ${refund}`)) return;
    try {
      await api.voidSale(sale.id);
      setDone(null);
    } catch (err) {
      setError(errorMessage(err, "Couldn't undo that sale."));
    }
    void load();
  };

  const change_ = Math.round(Number(received) * 100) - total;
  const taken = (method: StorePaymentMethod) =>
    sales.filter((s) => s.paymentMethod === method).reduce((n, s) => n + s.totalCents, 0);

  if (venmo) {
    return (
      <VenmoPayment
        total={total}
        busy={busy}
        error={error}
        onReceived={() => void charge("venmo")}
        onCancel={() => {
          setVenmo(false);
          setError(null);
        }}
      />
    );
  }
  if (paying) return <CardPayment {...paying} onPaid={complete} onClosed={closePayment} />;

  return (
    <div style={{ padding: "14px 20px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
      {done && (
        <div className="sd-card" role="status" style={{ padding: 14, background: "var(--blue-tint)" }}>
          <strong>
            Recorded {money(done.totalCents)} by {done.paymentMethod}.
          </strong>{" "}
          Hand over the items.
        </div>
      )}

      {!products && !error && <div className="sd-boot"><div className="sd-spinner" /></div>}
      {products?.length === 0 && <p className="sd-lead">No on-hand items yet. Add them under Products.</p>}

      {products && products.length > 0 && (
        <div className="sd-card" style={{ padding: 4 }}>
          {products.map((p) => (
            <div key={p.id} className="sd-crow" style={{ display: "block", padding: "8px 8px" }}>
              <button
                type="button"
                className="sd-row"
                aria-expanded={open === p.id}
                onClick={() => setOpen(open === p.id ? null : p.id)}
                style={{ width: "100%", gap: 12, background: "none", border: 0, padding: 0, color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", minHeight: 48 }}
              >
                {p.imageUrl && (
                  <img src={p.imageUrl} alt="" width={48} height={48} style={{ borderRadius: "var(--r-sm)", objectFit: "cover" }} />
                )}
                <span style={{ flex: 1, fontWeight: 700 }}>{p.title}</span>
                <span className="sd-meta">{open === p.id ? "▲" : "▼"}</span>
              </button>
              {open === p.id && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8, marginTop: 10 }}>
                  {p.variants.map((v) => {
                    const left = v.stock === null ? null : v.stock - inTicket(v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className={`sd-btn ${inTicket(v.id) ? "sd-btn-primary" : "sd-btn-secondary"}`}
                        disabled={left !== null && left <= 0}
                        onClick={() => change(p.title, v, 1)}
                        style={{ height: "auto", minHeight: 56, padding: "8px 6px", display: "block", whiteSpace: "normal" }}
                      >
                        <div style={{ fontWeight: 700 }}>{v.label}</div>
                        <div style={{ fontSize: 12, opacity: 0.8 }}>
                          {money(v.priceCents)}
                          {left !== null && ` · ${left} left`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {error && <p className="sd-lead" style={{ color: "var(--warn)" }}>{error}</p>}

      {ticket.length > 0 && (
        <div className="sd-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          {ticket.map((l) => (
            <div key={l.variant.id} className="sd-row" style={{ gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                {l.product} — {l.variant.label}
              </span>
              <Btn kind="ghost" sm aria-label="One fewer" onClick={() => change(l.product, l.variant, -1)}>−</Btn>
              <strong>{l.quantity}</strong>
              <Btn kind="ghost" sm aria-label="One more" onClick={() => change(l.product, l.variant, 1)}>+</Btn>
              <span style={{ width: 64, textAlign: "right" }}>{money(l.variant.priceCents * l.quantity)}</span>
            </div>
          ))}
          <input className="sd-input" type="email" placeholder="Email a receipt (optional)" aria-label="Email a receipt" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="sd-row" style={{ gap: 10 }}>
            <input className="sd-input" type="number" min={0} step="0.01" placeholder="Cash received (optional)" aria-label="Cash received" value={received} onChange={(e) => setReceived(e.target.value)} style={{ flex: 1 }} />
            {received && change_ >= 0 && <strong>Change {money(change_)}</strong>}
            {received && change_ < 0 && <span style={{ color: "var(--warn)" }}>Short {money(-change_)}</span>}
          </div>
        </div>
      )}

      {ticket.length > 0 && (
        <div style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "10px 0", display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="sd-row" style={{ justifyContent: "space-between", fontSize: 20, fontWeight: 800 }}>
            <span>Total</span>
            <span>{money(total)}</span>
          </div>
          <div className="sd-row" style={{ gap: 8 }}>
            <Btn kind="primary" block disabled={busy} onClick={() => void charge("cash")}>Paid in cash</Btn>
            <Btn kind="secondary" block disabled={busy} onClick={() => void charge("check")}>Paid by check</Btn>
          </div>
          <Btn kind="secondary" block disabled={busy} onClick={() => { setError(null); setVenmo(true); }}>Venmo</Btn>
          <Btn kind="secondary" block disabled={busy} onClick={() => void charge("card")}>Card (QR code)</Btn>
        </div>
      )}

      {sales.length > 0 && (
        <div className="sd-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="sd-label">
            Last 24 hours{me?.user.isSystemAdmin ? "" : " (yours)"} · cash {money(taken("cash"))} · checks{" "}
            {money(taken("check"))} · Venmo {money(taken("venmo"))} · card {money(taken("card"))}
          </div>
          {sales.map((s) => (
            <div key={s.id} className="sd-row" style={{ gap: 8 }}>
              <span className="sd-meta" style={{ flex: 1, minWidth: 0 }}>
                {formatClock(s.paidAt ?? s.createdAt, "en")} ·{" "}
                {s.lines.map((l) => `${l.quantity} × ${l.title} (${l.variantLabel})`).join(", ")}
              </span>
              <strong>{money(s.totalCents)}</strong>
              {(s.paymentMethod !== "card" || me?.user.isSystemAdmin) && (
                <button type="button" className="sd-link" onClick={() => void undo(s)}>Undo</button>
              )}
            </div>
          ))}
        </div>
      )}

      {me?.user.isSystemAdmin && <SellerSettings />}
    </div>
  );
}

export function Sell() {
  const desktop = useIsDesktop();
  const { me } = useSession();
  const admin = !!me?.user.isSystemAdmin;
  if (desktop) {
    return (
      <DesktopShell active={admin ? "admin" : "sell"} title="Sell">
        {admin && <AdminTabs />}
        <Body />
      </DesktopShell>
    );
  }
  return (
    <AppShell bottomNav={<BottomNav active={admin ? "admin" : "sell"} />}>
      <ScreenHeader title="Sell" />
      <div className="sd-scroll">
        {admin && <AdminTabs />}
        <Body />
      </div>
    </AppShell>
  );
}
