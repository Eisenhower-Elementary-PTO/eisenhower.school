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
import { formatClock } from "@sd/shared";
import type { StoreOrderDTO, StorePaymentMethod, StorePosProductDTO } from "@sd/shared";

type Variant = StorePosProductDTO["variants"][number];
interface TicketLine {
  product: string;
  variant: Variant;
  quantity: number;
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

  const charge = async (method: StorePaymentMethod) => {
    setBusy(true);
    setError(null);
    try {
      const { sale } = await api.posSale({
        items: ticket.map((l) => ({ variantId: l.variant.id, quantity: l.quantity })),
        method,
        email: email.trim() || undefined,
        expectedTotalCents: total,
        clientKey,
      });
      setDone(sale);
      setTicket([]);
      setEmail("");
      setReceived("");
      setOpen(null);
      setClientKey(crypto.randomUUID());
    } catch (err) {
      setError(errorMessage(err, "Not recorded. Check the connection and try again."));
    } finally {
      setBusy(false);
      void load();
    }
  };

  const undo = async (sale: StoreOrderDTO) => {
    if (!window.confirm(`Undo the ${money(sale.totalCents)} ${sale.paymentMethod} sale? Give the money back.`)) return;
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
        </div>
      )}

      {sales.length > 0 && (
        <div className="sd-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="sd-label">
            Last 24 hours{me?.user.isSystemAdmin ? "" : " (yours)"} · cash {money(taken("cash"))} · checks{" "}
            {money(taken("check"))}
          </div>
          {sales.map((s) => (
            <div key={s.id} className="sd-row" style={{ gap: 8 }}>
              <span className="sd-meta" style={{ flex: 1, minWidth: 0 }}>
                {formatClock(s.paidAt ?? s.createdAt, "en")} ·{" "}
                {s.lines.map((l) => `${l.quantity} × ${l.title} (${l.variantLabel})`).join(", ")}
              </span>
              <strong>{money(s.totalCents)}</strong>
              <button type="button" className="sd-link" onClick={() => void undo(s)}>Undo</button>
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
