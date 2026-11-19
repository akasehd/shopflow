import type { Metadata } from "next";
import Link from "next/link";
import { getCart } from "@/lib/store";
import { getCartId } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ShopFlow — Goods for a better desk", template: "%s · ShopFlow" },
  description: "Considered goods for the home office: desks, lighting, paper and small comforts.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cart = getCart(await getCartId());
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="wrap row">
            <Link href="/" className="brand"><span className="mark" aria-hidden="true">S</span>ShopFlow</Link>
            <form action="/" className="search" role="search">
              <input name="q" type="search" placeholder="Search products" aria-label="Search products" />
            </form>
            <nav className="row gap">
              <Link href="/">Shop</Link>
              <Link href="/cart" className="cart-link">Cart{cart.count > 0 && <span className="count" aria-label={`${cart.count} items`}>{cart.count}</span>}</Link>
            </nav>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="site-footer">
          <div className="wrap row">
            <span>© {new Date().getFullYear()} ShopFlow</span>
            <span className="muted">Free shipping on orders over $75 · 30-day returns</span>
            <Link href="/admin" className="muted">Admin</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
