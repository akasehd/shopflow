import type { Metadata } from "next";
import Link from "next/link";
import { getCart, formatMoney, FREE_SHIPPING_CENTS, MAX_PER_ITEM } from "@/lib/store";
import { getCartId } from "@/lib/session";
import { stripeEnabled } from "@/lib/payments";
import { ProductArt } from "@/components/product-art";
import { CheckoutForm } from "@/components/checkout-form";
import { updateQuantityAction, removeFromCartAction } from "../actions";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const cart = getCart(await getCartId());
  const { checkout } = await searchParams;
  const toFree = FREE_SHIPPING_CENTS - cart.subtotalCents;

  if (!cart.lines.length) {
    return (
      <section className="empty-cart">
        <h1>Your cart is empty</h1>
        <p className="muted">Find something good for your desk.</p>
        <Link href="/" className="btn primary">Browse the shop</Link>
      </section>
    );
  }

  return (
    <>
      <h1 className="page-title">Your cart</h1>
      {checkout === "cancelled" && <p className="notice">Checkout was cancelled. Your cart is just as you left it.</p>}
      <div className="cart">
        <ul className="lines">
          {cart.lines.map(({ product: p, quantity, lineCents }) => {
            const short = quantity > p.stock;
            return (
              <li key={p.id} className="line">
                <Link href={`/products/${p.slug}`}><ProductArt hue={p.hue} category={p.category} name={p.name} className="thumb" /></Link>
                <div className="line-info">
                  <Link href={`/products/${p.slug}`}><strong>{p.name}</strong></Link>
                  <span className="muted small">{formatMoney(p.priceCents)} each</span>
                  {short && <span className="error small">{p.stock ? `Only ${p.stock} left. Lower the quantity to check out.` : "Sold out. Remove it to check out."}</span>}
                  {!p.active && <span className="error small">No longer available.</span>}
                </div>
                <form action={updateQuantityAction} className="line-qty">
                  <input type="hidden" name="productId" value={p.id} />
                  <label className="sr-only" htmlFor={`q-${p.id}`}>Quantity for {p.name}</label>
                  <select id={`q-${p.id}`} name="quantity" defaultValue={quantity}>
                    {Array.from({ length: Math.max(quantity, Math.min(MAX_PER_ITEM, p.stock)) }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
                  </select>
                  <button className="btn ghost sm">Update</button>
                </form>
                <strong className="line-total">{formatMoney(lineCents)}</strong>
                <form action={removeFromCartAction}>
                  <input type="hidden" name="productId" value={p.id} />
                  <button className="link-btn" aria-label={`Remove ${p.name}`}>Remove</button>
                </form>
              </li>
            );
          })}
        </ul>
        <aside className="summary">
          <h2>Summary</h2>
          <dl>
            <div><dt>Subtotal</dt><dd>{formatMoney(cart.subtotalCents)}</dd></div>
            <div><dt>Shipping</dt><dd>{cart.shippingCents ? formatMoney(cart.shippingCents) : "Free"}</dd></div>
            <div className="total"><dt>Total</dt><dd>{formatMoney(cart.totalCents)}</dd></div>
          </dl>
          {toFree > 0 && <p className="muted small">Add {formatMoney(toFree)} more for free shipping.</p>}
          <CheckoutForm label={stripeEnabled() ? "Check out with Stripe" : "Check out (test mode)"} />
          <p className="muted small">{stripeEnabled() ? "You'll enter payment and shipping details on Stripe's secure page." : "Stripe isn't configured, so checkout uses a local test page. No real payment is taken."}</p>
        </aside>
      </div>
    </>
  );
}
