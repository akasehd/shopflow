import Link from "next/link";
import { requireAdmin } from "@/lib/session";
import { listOrders, salesStats, formatMoney, allowedTransitions, type OrderStatus } from "@/lib/store";
import { AdminNav, StatusBadge } from "./admin-nav";
import { setStatusAction } from "./actions";

export const metadata = { title: "Orders · Admin", robots: { index: false } };
export const dynamic = "force-dynamic";

const FILTERS: (OrderStatus | undefined)[] = [undefined, "paid", "shipped", "delivered", "pending", "cancelled"];

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: OrderStatus }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const orders = listOrders({ status: FILTERS.includes(status) ? status : undefined });
  const stats = salesStats();

  return (
    <>
      <h1 className="page-title">Admin</h1>
      <AdminNav current="orders" />
      <div className="stats">
        <div><span className="muted small">Revenue, 30 days</span><strong>{formatMoney(stats.revenue30d)}</strong></div>
        <div><span className="muted small">Orders, 30 days</span><strong>{stats.orders30d}</strong></div>
        <div><span className="muted small">Ready to ship</span><strong>{stats.toShip}</strong></div>
        <div><span className="muted small">Low stock</span><strong>{stats.lowStock.length}</strong>
          {stats.lowStock.length > 0 && <span className="small muted">{stats.lowStock.map((p) => `${p.name} (${p.stock})`).join(", ")}</span>}</div>
      </div>
      <nav className="chips" aria-label="Filter orders">
        {FILTERS.map((f) => <Link key={f ?? "all"} href={f ? `/admin?status=${f}` : "/admin"} className={status === f ? "chip on" : "chip"}>{f ?? "All"}</Link>)}
      </nav>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/admin/orders/${o.id}`} className="mono">{o.id.slice(0, 12)}…</Link></td>
                <td className="small">{new Date(o.createdAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}</td>
                <td>{o.email}</td>
                <td>{o.items.reduce((s, i) => s + i.quantity, 0)}</td>
                <td>{formatMoney(o.totalCents, o.currency)}</td>
                <td><StatusBadge status={o.status} /></td>
                <td>
                  {allowedTransitions(o.status).filter((s) => s !== "cancelled").map((s) => (
                    <form key={s} action={setStatusAction}>
                      <input type="hidden" name="orderId" value={o.id} />
                      <input type="hidden" name="status" value={s} />
                      <button className="btn ghost sm">Mark {s}</button>
                    </form>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {orders.length === 0 && <p className="empty">No orders yet.</p>}
      </div>
    </>
  );
}
