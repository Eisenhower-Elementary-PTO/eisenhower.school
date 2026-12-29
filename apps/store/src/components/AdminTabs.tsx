import { Link, useLocation } from "react-router-dom";

const TABS: [string, string][] = [
  ["/admin", "Products"],
  ["/admin/orders", "Orders"],
  ["/sell", "Sell"],
];

export function AdminTabs() {
  const { pathname } = useLocation();
  return (
    <nav className="sd-row" style={{ gap: 6, padding: "14px 20px 0" }} aria-label="Store admin">
      {TABS.map(([path, label]) => {
        const on = path === "/admin" ? pathname === path || pathname.startsWith("/admin/products") : pathname === path;
        return (
          <Link
            key={path}
            to={path}
            className={`sd-btn sd-btn-sm ${on ? "sd-btn-primary" : "sd-btn-ghost"}`}
            style={{ textDecoration: "none" }}
            aria-current={on ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
