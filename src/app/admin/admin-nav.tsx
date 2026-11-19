import Link from "next/link";
import { logoutAction } from "./actions";

export function AdminNav({ current }: { current: "orders" | "products" }) {
  return (
    <div className="admin-nav">
      <nav className="chips">
        <Link href="/admin" className={current === "orders" ? "chip on" : "chip"}>Orders</Link>
        <Link href="/admin/products" className={current === "products" ? "chip on" : "chip"}>Products</Link>
      </nav>
      <form action={logoutAction}><button className="link-btn">Sign out</button></form>
    </div>
  );
}

export const StatusBadge = ({ status }: { status: string }) => <span className={`status s-${status}`}>{status}</span>;
