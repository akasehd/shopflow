import { notFound } from "next/navigation";
import { getOrder, formatMoney } from "@/lib/store";
import { stripeEnabled } from "@/lib/payments";
import { completeTestCheckoutAction } from "../../../actions";

export const metadata = { title: "Test checkout" };

/** Stands in for Stripe Checkout when no key is configured. Never available in production. */
export default async function TestCheckout({ params }: { params: Promise<{ orderId: string }> }) {
  if (stripeEnabled() || process.env.NODE_ENV === "production") notFound();
  const order = getOrder((await params).orderId);
  if (!order || order.status !== "pending") notFound();
  return (
    <section className="narrow">
      <p className="notice">Test mode: Stripe isn't configured, so no payment is taken. Set <code>STRIPE_SECRET_KEY</code> to use real Stripe Checkout.</p>
      <h1 className="page-title">Complete your order</h1>
      <ul className="mini-lines">
        {order.items.map((i) => <li key={i.name}><span>{i.quantity} × {i.name}</span><span>{formatMoney(i.priceCents * i.quantity)}</span></li>)}
        <li><span>Shipping</span><span>{order.shippingCents ? formatMoney(order.shippingCents) : "Free"}</span></li>
        <li className="total"><span>Total</span><span>{formatMoney(order.totalCents)}</span></li>
      </ul>
      <form action={completeTestCheckoutAction} className="checkout-form">
        <input type="hidden" name="orderId" value={order.id} />
        <label className="field">Name<input name="name" autoComplete="name" defaultValue="Test Customer" /></label>
        <label className="field">Shipping address<input name="address" autoComplete="street-address" defaultValue="1 Test Street, Pasig 1600, PH" /></label>
        <button className="btn primary lg block">Place test order</button>
      </form>
    </section>
  );
}
