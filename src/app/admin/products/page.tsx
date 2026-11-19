import Link from "next/link";
import { requireAdmin } from "@/lib/session";
import { listProducts, formatMoney } from "@/lib/store";
import { ProductArt } from "@/components/product-art";
import { AdminNav } from "../admin-nav";

export const metadata = { title: "Products · Admin", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminProducts() {
  await requireAdmin();
  const products = listProducts({ includeInactive: true, sort: "name" });
  return (
    <>
      <h1 className="page-title">Admin</h1>
      <AdminNav current="products" />
      <div className="row" style={{ marginBottom: 16 }}>
        <span className="muted">{products.length} products</span>
        <Link href="/admin/products/new" className="btn primary sm">Add product</Link>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th></th><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td><ProductArt hue={p.hue} category={p.category} name={p.name} className="tiny" /></td>
                <td><Link href={`/admin/products/${p.id}`}><strong>{p.name}</strong></Link><div className="muted small mono">/{p.slug}</div></td>
                <td>{p.category}</td>
                <td>{formatMoney(p.priceCents)}</td>
                <td className={p.stock === 0 ? "error" : p.stock <= 5 ? "warn" : ""}>{p.stock}</td>
                <td>{p.active ? <span className="status s-paid">Active</span> : <span className="status s-cancelled">Hidden</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
