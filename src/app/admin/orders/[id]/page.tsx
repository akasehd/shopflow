import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { getOrder, formatMoney, allowedTransitions } from "@/lib/store";
import { AdminNav, StatusBadge } from "../../admin-nav";
import { setStatusAction } from "../../actions";

export const metadata = { title: "Order · Admin", robots: { index: false } };

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const order = getOrder((await params).id);
  if (!order) notFound();
  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }) : "—");
  return (
    <>
      <h1 className="page-title">Order <span className="mono">{order.id}</span></h1>
      <AdminNav current="orders" />
      <div className="cart">
        <section>
          <ul className="mini-lines">
            {order.items.map((i) => <li key={i.name}><span>{i.quantity} × {i.name} <span className="muted small">at {formatMoney(i.priceCents, order.currency)}</span></span><span>{formatMoney(i.priceCents * i.quantity, order.currency)}</span></li>)}
            <li><span>Shipping</span><span>{formatMoney(order.shippingCents, order.currency)}</span></li>
            <li className="total"><span>Total</span><span>{formatMoney(order.totalCents, order.currency)}</span></li>
          </ul>
          <p className="small muted">Prices are as charged at checkout, even if the catalog has changed since.</p>
        </section>
        <aside className="summary">
          <dl>
            <div><dt>Status</dt><dd><StatusBadge status={order.status} /></dd></div>
            <div><dt>Customer</dt><dd>{order.email}</dd></div>
            <div><dt>Ship to</dt><dd>{order.shippingName ?? "—"}<br />{order.shippingAddress}</dd></div>
            <div><dt>Placed</dt><dd>{when(order.createdAt)}</dd></div>
            <div><dt>Paid</dt><dd>{when(order.paidAt)}</dd></div>
            {order.stripeSessionId && <div><dt>Stripe</dt><dd className="mono small">{order.stripeSessionId}</dd></div>}
          </dl>
          {allowedTransitions(order.status).map((s) => (
            <form key={s} action={setStatusAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="status" value={s} />
              <button className={`btn ${s === "cancelled" ? "ghost danger" : "primary"} block`}>{s === "cancelled" ? "Cancel order" : `Mark as ${s}`}</button>
            </form>
          ))}
          {order.status === "paid" && <p className="small muted">Cancelling restocks the items. Issue the refund from the Stripe dashboard.</p>}
        </aside>
      </div>
      <Link href="/admin" className="small">Back to orders</Link>
    </>
  );
}
