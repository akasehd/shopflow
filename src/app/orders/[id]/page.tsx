import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrder, formatMoney, type OrderStatus } from "@/lib/store";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata: Metadata = { title: "Order", robots: { index: false } };

const STEPS: OrderStatus[] = ["paid", "shipped", "delivered"];
const COPY: Record<OrderStatus, { title: string; body: string }> = {
  pending: { title: "Confirming your payment…", body: "This usually takes a few seconds. The page updates on its own." },
  paid: { title: "Thanks, your order is confirmed", body: "We're packing it now. Check this page for shipping updates." },
  shipped: { title: "Your order is on its way", body: "It should arrive in 3 to 7 business days." },
  delivered: { title: "Delivered", body: "We hope you enjoy it. Returns are free for 30 days." },
  cancelled: { title: "This order was cancelled", body: "If you were charged, the refund goes back to your original payment method. Contact us with any questions." },
};

/** Order ids are long random strings, so the URL itself is the access token for guest orders. */
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const order = getOrder((await params).id);
  if (!order) notFound();
  const copy = COPY[order.status];
  const reached = STEPS.indexOf(order.status);

  return (
    <section className="narrow">
      {order.status === "pending" && <AutoRefresh seconds={2} />}
      <p className="muted small">Order {order.id}</p>
      <h1 className="page-title">{copy.title}</h1>
      <p className="muted">{copy.body}</p>

      {order.status !== "pending" && order.status !== "cancelled" && (
        <ol className="progress" aria-label="Order progress">
          {STEPS.map((s, i) => <li key={s} className={i <= reached ? "done" : ""}>{s[0].toUpperCase() + s.slice(1)}</li>)}
        </ol>
      )}

      <ul className="mini-lines">
        {order.items.map((i) => <li key={i.name}><span>{i.quantity} × {i.name}</span><span>{formatMoney(i.priceCents * i.quantity, order.currency)}</span></li>)}
        <li><span>Shipping</span><span>{order.shippingCents ? formatMoney(order.shippingCents, order.currency) : "Free"}</span></li>
        <li className="total"><span>Total</span><span>{formatMoney(order.totalCents, order.currency)}</span></li>
      </ul>
      {order.shippingAddress && <p className="small"><strong>Shipping to</strong><br />{order.shippingName}<br />{order.shippingAddress}</p>}
      <p className="small muted">Order email: {order.email}</p>
      <Link href="/" className="btn ghost">Continue shopping</Link>
    </section>
  );
}
