// Admin: one product, everything about it that the PTO decides.
//
// Text, sizes and prices are saved together with one button. Pictures and
// publishing act at once.
//
// English-only by convention, like the other admin screens.

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppShell, BottomNav } from "../components/AppShell.js";
import { AdminTabs } from "../components/AdminTabs.js";
import { DesktopShell } from "../components/DesktopShell.js";
import { Btn, Tag } from "../components/atoms.js";
import { ScreenHeader } from "../components/parts.js";
import { useIsDesktop } from "../lib/useIsDesktop.js";
import { api, errorMessage } from "../lib/api.js";
import type { StoreProductDTO } from "@sd/shared";

interface Option {
  /** Null until saved. */
  id: string | null;
  key: string;
  label: string;
  price: string;
  /** Blank = not counted. */
  stock: string;
}

function optionsOf(product: StoreProductDTO): Option[] {
  return product.variants.map((v) => ({
    id: v.id,
    key: v.id,
    label: v.label,
    price: (v.priceCents / 100).toFixed(2),
    stock: v.stock === null ? "" : String(v.stock),
  }));
}

const cents = (price: string) => Math.round(Number(price) * 100);
const count = (stock: string) => (stock.trim() === "" ? null : Number(stock));

function Editor({ initial }: { initial: StoreProductDTO }) {
  const [product, setProduct] = useState(initial);
  const onHand = product.delivery === "handout";
  const [name, setName] = useState((onHand ? initial.title : initial.titleOverride) ?? "");
  const [blurb, setBlurb] = useState(initial.blurb ?? "");
  const [options, setOptions] = useState(() => optionsOf(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const run = async (fn: () => Promise<{ product: StoreProductDTO }>) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const next = (await fn()).product;
      setProduct(next);
      return next;
    } catch (err) {
      setError(errorMessage(err, "That didn't save."));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const edit = (key: string, change: Partial<Option>) =>
    setOptions((list) => list.map((o) => (o.key === key ? { ...o, ...change } : o)));

  const save = async () => {
    if (options.some((o) => o.price.trim() === "" || !(cents(o.price) >= 0))) {
      setError("Every option needs a price.");
      return;
    }
    const before = new Map(optionsOf(product).map((o) => [o.key, o]));
    const existing = options.filter((o) => o.id !== null);
    const next = await run(() =>
      api.patchProduct(product.id, {
        titleOverride: name.trim() && name.trim() !== product.printfulTitle ? name.trim() : null,
        blurb: blurb.trim() || null,
        variantPrices: Object.fromEntries(existing.map((o) => [o.key, cents(o.price)])),
        ...(onHand
          ? {
              variantLabels: Object.fromEntries(existing.map((o) => [o.key, o.label])),
              // Only edited counts, so saving can't put back stock that sold
              // while this page was open.
              variantStock: Object.fromEntries(
                existing
                  .filter((o) => o.stock !== before.get(o.key)?.stock)
                  .map((o) => [o.key, count(o.stock)]),
              ),
              addVariants: options
                .filter((o) => o.id === null)
                .map((o) => ({ label: o.label, priceCents: cents(o.price), stock: count(o.stock) })),
              removeVariants: [...before.keys()].filter((key) => !options.some((o) => o.key === key)),
            }
          : {}),
      }),
    );
    if (next) {
      setOptions(optionsOf(next));
      setSaved(true);
    }
  };

  const upload = async (files: File[]) => {
    for (const file of files) {
      if (!(await run(() => api.addProductImage(product.id, file)))) return;
    }
  };

  const card = { padding: 14, display: "flex", flexDirection: "column" as const, gap: 10 };
  const narrow = { padding: "4px 8px" };

  return (
    <div style={{ padding: "16px 20px 32px", display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="sd-row" style={{ gap: 10, flexWrap: "wrap" }}>
        <Link className="sd-link" to="/admin">← All products</Link>
        <div style={{ flex: 1 }} />
        {product.published ? <Tag tone="blue">Published</Tag> : <Tag tone="line">Draft</Tag>}
        {product.published && <a className="sd-link" href={`/p/${product.slug}`}>View in store</a>}
        <Btn
          kind="secondary"
          sm
          disabled={busy}
          onClick={() => void run(() => api.patchProduct(product.id, { published: !product.published }))}
        >
          {product.published ? "Unpublish" : "Publish"}
        </Btn>
      </div>

      <div className="sd-card" style={card}>
        <div className="sd-label">Pictures{onHand ? " · the first is the main one" : ""}</div>
        <div className="sd-row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
          {!onHand && product.imageUrl && (
            <figure style={{ margin: 0, width: 120 }}>
              <img src={product.imageUrl} alt="" width={120} height={120} style={{ borderRadius: "var(--r-sm)", objectFit: "cover" }} />
              <figcaption className="sd-meta">From Printful</figcaption>
            </figure>
          )}
          {product.images.map((image, i) => (
            <figure key={image.id} style={{ margin: 0, width: 120 }}>
              <img src={image.url} alt="" width={120} height={120} style={{ borderRadius: "var(--r-sm)", objectFit: "cover" }} />
              <div className="sd-row" style={{ gap: 8, fontSize: 13 }}>
                {onHand && i > 0 && (
                  <button type="button" className="sd-link" disabled={busy} onClick={() => void run(() => api.setMainImage(product.id, image.id))}>
                    Make main
                  </button>
                )}
                <button type="button" className="sd-link" disabled={busy} onClick={() => void run(() => api.removeProductImage(product.id, image.id))}>
                  Remove
                </button>
              </div>
            </figure>
          ))}
        </div>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          aria-label="Add pictures"
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void upload(files);
          }}
        />
      </div>

      <div className="sd-card" style={card}>
        <label className="sd-label" htmlFor="name">
          {onHand ? "Name" : `Name — leave blank to use Printful's (${product.printfulTitle})`}
        </label>
        <input id="name" className="sd-input" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="sd-label" htmlFor="blurb">Description</label>
        <textarea id="blurb" className="sd-input" rows={7} value={blurb} onChange={(e) => setBlurb(e.target.value)} />
        <div className="sd-meta">Web address: /p/{product.slug}</div>
      </div>

      <div className="sd-card" style={card}>
        <div className="sd-label">{onHand ? "Sizes and stock · leave “On hand” blank if not counted" : "Price per size"}</div>
        <div className="sd-row sd-meta" style={{ gap: 8 }}>
          <span style={{ flex: 1 }}>{onHand ? "Option" : "Size"}</span>
          <span style={{ width: 92 }}>Price ($)</span>
          {onHand && (
            <>
              <span style={{ width: 76 }}>On hand</span>
              <span style={{ width: 24 }} />
            </>
          )}
        </div>
        {options.map((o) => (
          <div key={o.key} className="sd-row" style={{ gap: 8 }}>
            {onHand ? (
              <input className="sd-input" aria-label="Option name" value={o.label} onChange={(e) => edit(o.key, { label: e.target.value })} style={{ ...narrow, flex: 1, minWidth: 0 }} />
            ) : (
              <span style={{ flex: 1, minWidth: 0 }}>{o.label}</span>
            )}
            <input className="sd-input" type="number" min={0} step="0.01" aria-label={`Price for ${o.label}`} value={o.price} onChange={(e) => edit(o.key, { price: e.target.value })} style={{ ...narrow, width: 92 }} />
            {onHand && (
              <>
                <input className="sd-input" type="number" min={0} step={1} aria-label={`Number on hand for ${o.label}`} value={o.stock} onChange={(e) => edit(o.key, { stock: e.target.value })} style={{ ...narrow, width: 76 }} />
                <button type="button" className="sd-link" aria-label={`Remove ${o.label}`} style={{ width: 24 }} onClick={() => setOptions((list) => list.filter((x) => x.key !== o.key))}>
                  ✕
                </button>
              </>
            )}
          </div>
        ))}
        {onHand && (
          <Btn
            kind="ghost"
            sm
            onClick={() => setOptions((list) => [...list, { id: null, key: crypto.randomUUID(), label: "", price: "", stock: "" }])}
          >
            Add option
          </Btn>
        )}
      </div>

      <div style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "10px 0" }}>
      {error && <p className="sd-lead" style={{ color: "var(--warn)", fontSize: 13.5 }}>{error}</p>}
      <div className="sd-row" style={{ gap: 10 }}>
        <Btn kind="primary" disabled={busy} onClick={() => void save()}>Save changes</Btn>
        {saved && <span className="sd-meta">Saved.</span>}
        <div style={{ flex: 1 }} />
        {!onHand && (
          <Btn
            kind="ghost"
            sm
            disabled={busy}
            onClick={() => void run(() => api.syncProduct(product.id)).then((next) => next && setOptions(optionsOf(next)))}
          >
            Sync from Printful
          </Btn>
        )}
      </div>
      </div>
    </div>
  );
}

function Body() {
  const { id = "" } = useParams();
  const [product, setProduct] = useState<StoreProductDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .adminProduct(id)
      .then((res) => setProduct(res.product))
      .catch(() => setError("Couldn't load that product."));
  }, [id]);

  if (error) return <p className="sd-lead" style={{ padding: 20 }}>{error}</p>;
  if (!product) return <div className="sd-boot"><div className="sd-spinner" /></div>;
  return <Editor key={product.id} initial={product} />;
}

export function AdminProduct() {
  const desktop = useIsDesktop();
  if (desktop) {
    return (
      <DesktopShell active="admin" title="Edit product">
        <AdminTabs />
        <Body />
      </DesktopShell>
    );
  }
  return (
    <AppShell bottomNav={<BottomNav active="admin" />}>
      <ScreenHeader title="Edit product" />
      <div className="sd-scroll">
        <AdminTabs />
        <Body />
      </div>
    </AppShell>
  );
}
