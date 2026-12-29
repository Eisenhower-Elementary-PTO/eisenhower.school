// Admin: the catalog.
//
// This is the screen the whole "admins administrate the inventory" ask resolves
// to, and what it does NOT do is as deliberate as what it does. Designs, mockups
// and variants are Printful's — you cannot make a t-shirt without their mockup
// generator, and a second place to do it would only drift. What a PTO actually
// needs to control is here: whether an item is for sale, what it is called, what
// it says, what each size costs, and what order things appear in.
//
// "Add" imports a Printful design as an UNPUBLISHED product. "Remove" unpublishes
// it — there is no hard delete, because a past order's lines are frozen and the
// only thing a delete would buy is having to re-import and re-price the same
// design next season, losing the slug people have been sharing all year.
//
// English-only by convention, like the calendar's and newsletter's admin screens.

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { AppShell, BottomNav } from "../components/AppShell.js";
import { AdminTabs } from "../components/AdminTabs.js";
import { DesktopShell } from "../components/DesktopShell.js";
import { Btn, Tag } from "../components/atoms.js";
import { ScreenHeader } from "../components/parts.js";
import { useIsDesktop } from "../lib/useIsDesktop.js";
import { api, errorMessage, money } from "../lib/api.js";
import type { StorePrintfulCatalogItemDTO, StoreProductDTO } from "@sd/shared";

function ProductRow({
  product,
  onUp,
  onDown,
}: {
  product: StoreProductDTO;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const image = product.imageUrl ?? product.images[0]?.url;
  const counted = product.variants.filter((v) => v.stock !== null);
  const facts = [
    product.delivery === "handout" ? "On hand" : "Printful",
    product.variants.length > 0 && `from ${money(Math.min(...product.variants.map((v) => v.priceCents)))}`,
    counted.length > 0 && `${counted.reduce((n, v) => n + (v.stock ?? 0), 0)} in stock`,
  ].filter(Boolean);
  return (
    <div className="sd-crow" style={{ alignItems: "center", padding: "12px 10px" }}>
    <div style={{ display: "flex", flexDirection: "column" }}>
      <button type="button" className="sd-link" aria-label={`Move ${product.title} up`} disabled={!onUp} onClick={onUp} style={{ opacity: onUp ? 1 : 0.25 }}>▲</button>
      <button type="button" className="sd-link" aria-label={`Move ${product.title} down`} disabled={!onDown} onClick={onDown} style={{ opacity: onDown ? 1 : 0.25 }}>▼</button>
    </div>
    <Link
      to={`/admin/products/${product.id}`}
      className="sd-row"
      style={{ flex: 1, minWidth: 0, gap: 11, color: "inherit", textDecoration: "none" }}
    >
      {image ? (
        <img src={image} alt="" width={48} height={48} style={{ borderRadius: "var(--r-sm)", objectFit: "cover", flex: "0 0 auto" }} />
      ) : (
        <div style={{ width: 48, height: 48, borderRadius: "var(--r-sm)", background: "var(--bg)", flex: "0 0 auto" }} />
      )}
      <div className="sd-cmain">
        <div style={{ fontWeight: 700 }}>{product.title}</div>
        <div className="sd-meta">{facts.join(" · ")}</div>
      </div>
      {product.published ? <Tag tone="blue">Published</Tag> : <Tag tone="line">Draft</Tag>}
      <Icon name="chevright" size={16} />
    </Link>
    </div>
  );
}

/** One option per line: `label | price | number on hand`. */
function NewStockForm({ onCreated }: { onCreated: (product: StoreProductDTO) => void }) {
  const [title, setTitle] = useState("");
  const [blurb, setBlurb] = useState("");
  const [options, setOptions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const variants = options
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [label = "", price = "", stock = ""] = line.split("|").map((x) => x.trim());
        return {
          label,
          priceCents: price === "" ? NaN : Math.round(Number(price.replace("$", "")) * 100),
          stock: stock === "" ? null : Number(stock),
        };
      });
    if (variants.some((v) => !Number.isFinite(v.priceCents))) {
      setError("Every line needs a price, like: Youth S | 18 | 5");
      return;
    }
    setBusy(true);
    try {
      onCreated((await api.createStockProduct({ title, blurb, variants })).product);
    } catch (err) {
      setError(errorMessage(err, "That didn't save."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="sd-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <label className="sd-label" htmlFor="new-title">Name</label>
      <input id="new-title" className="sd-input" required value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="sd-label" htmlFor="new-blurb">Description</label>
      <textarea id="new-blurb" className="sd-input" rows={5} value={blurb} onChange={(e) => setBlurb(e.target.value)} />
      <label className="sd-label" htmlFor="new-options">
        Sizes, one per line: label | price | number on hand (leave off if not counted)
      </label>
      <textarea
        id="new-options"
        className="sd-input"
        rows={6}
        required
        placeholder={"Youth S | 18 | 5\nAdult M | 20 | 3"}
        value={options}
        onChange={(e) => setOptions(e.target.value)}
      />
      {error && <p className="sd-meta" style={{ color: "var(--warn)" }}>{error}</p>}
      <Btn kind="primary" sm type="submit" disabled={busy}>Create draft</Btn>
    </form>
  );
}

function Body() {
  const [products, setProducts] = useState<StoreProductDTO[] | null>(null);
  const [catalog, setCatalog] = useState<StorePrintfulCatalogItemDTO[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.adminProducts().then((res) => setProducts(res.products)).catch(() => setError("Couldn't load products."));
  }, []);

  // Renumbers the whole list, so two equal positions can't pin a row in place.
  const move = async (from: number, to: number) => {
    const next = [...(products ?? [])];
    next.splice(to, 0, ...next.splice(from, 1));
    setProducts(next.map((p, i) => ({ ...p, sortOrder: i })));
    try {
      await Promise.all(next.map((p, i) => (p.sortOrder === i ? null : api.patchProduct(p.id, { sortOrder: i }))));
    } catch (err) {
      setError(errorMessage(err, "The new order didn't save."));
    }
  };

  const loadCatalog = async () => {
    setCatalogError(null);
    try {
      setCatalog((await api.printfulCatalog()).items);
    } catch (err) {
      // The commonest cause by far is no PRINTFUL_API_KEY, which is the normal
      // state in local dev — say so rather than showing a bare failure.
      setCatalogError(errorMessage(err, "Couldn't reach Printful. Is PRINTFUL_API_KEY set?"));
    }
  };

  const doImport = async (printfulSyncProductId: string) => {
    setImporting(printfulSyncProductId);
    try {
      const { product } = await api.importProduct(printfulSyncProductId);
      setProducts((list) => [...(list ?? []), product]);
      setCatalog((items) =>
        (items ?? []).map((i) =>
          i.printfulSyncProductId === printfulSyncProductId ? { ...i, importedAs: product.id } : i,
        ),
      );
    } catch (err) {
      setError(errorMessage(err, "Couldn't import that design."));
    } finally {
      setImporting(null);
    }
  };

  return (
    <div style={{ padding: "16px 20px 32px", display: "flex", flexDirection: "column", gap: 18 }}>
      {error && <p className="sd-lead" style={{ color: "var(--warn)", fontSize: 13.5 }}>{error}</p>}

      <div className="sd-row" style={{ justifyContent: "space-between", gap: 8 }}>
        <span className="sd-h2">Products</span>
        <div className="sd-row" style={{ gap: 8 }}>
          <Btn kind="secondary" sm onClick={() => setAdding((a) => !a)}>Add on-hand item</Btn>
          <Btn kind="secondary" sm onClick={() => void loadCatalog()}>Add from Printful</Btn>
        </div>
      </div>

      {adding && (
        <NewStockForm onCreated={(product) => navigate(`/admin/products/${product.id}`)} />
      )}

      {catalogError && <p className="sd-lead" style={{ color: "var(--warn)", fontSize: 13.5 }}>{catalogError}</p>}

      {catalog && (
        <div className="sd-card" style={{ padding: 4 }}>
          {catalog.map((item) => (
            <div key={item.printfulSyncProductId} className="sd-crow">
              {item.thumbnailUrl && (
                <img src={item.thumbnailUrl} alt="" width={36} height={36} style={{ borderRadius: 8, objectFit: "cover" }} />
              )}
              <div className="sd-cmain">
                <div style={{ fontWeight: 600 }}>{item.name}</div>
                <div className="sd-meta">{item.variantCount} variants</div>
              </div>
              {item.importedAs ? (
                <Tag tone="line">Added</Tag>
              ) : (
                <Btn
                  kind="primary"
                  sm
                  disabled={importing === item.printfulSyncProductId}
                  onClick={() => void doImport(item.printfulSyncProductId)}
                >
                  Add
                </Btn>
              )}
            </div>
          ))}
          {catalog.length === 0 && <p className="sd-meta" style={{ padding: 12 }}>Nothing in that Printful store yet.</p>}
        </div>
      )}

      {!products && <div className="sd-boot"><div className="sd-spinner" /></div>}
      {products?.length === 0 && <p className="sd-lead">Nothing imported yet.</p>}
      {products && products.length > 0 && (
        <div className="sd-card" style={{ padding: 4 }}>
          {products.map((product, i) => (
            <ProductRow
              key={product.id}
              product={product}
              onUp={i > 0 ? () => void move(i, i - 1) : undefined}
              onDown={i < products.length - 1 ? () => void move(i, i + 1) : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminProducts() {
  const desktop = useIsDesktop();

  if (desktop) {
    return (
      <DesktopShell active="admin" title="Store admin">
        <AdminTabs />
        <Body />
      </DesktopShell>
    );
  }
  return (
    <AppShell bottomNav={<BottomNav active="admin" />}>
      <ScreenHeader title="Store admin" />
      <div className="sd-scroll">
        <AdminTabs />
        <Body />
      </div>
    </AppShell>
  );
}
