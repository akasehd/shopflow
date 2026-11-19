// Store logic as plain functions over the database: catalog, cart, orders and
// fulfilment. Nothing here knows about Next.js or Stripe, so it's unit tested directly.
import { randomBytes } from "node:crypto";
import { db, transaction } from "./db";

export const CURRENCY = (process.env.SHOPFLOW_CURRENCY ?? "usd").toLowerCase();
export const FREE_SHIPPING_CENTS = 7500;
export const SHIPPING_CENTS = 600;
export const MAX_PER_ITEM = 10;

export type Product = {
  id: number; slug: string; name: string; description: string; category: string;
  priceCents: number; stock: number; hue: number; active: boolean;
};
export type CartLine = { product: Product; quantity: number; lineCents: number };
export type Cart = { lines: CartLine[]; count: number; subtotalCents: number; shippingCents: number; totalCents: number };
export type OrderStatus = "pending" | "paid" | "shipped" | "delivered" | "cancelled";
export type Order = {
  id: string; cartId: string; email: string; status: OrderStatus; subtotalCents: number; shippingCents: number; totalCents: number;
  currency: string; stripeSessionId: string | null; shippingName: string | null; shippingAddress: string | null;
  createdAt: number; paidAt: number | null; items: { productId: number | null; name: string; priceCents: number; quantity: number }[];
};

export class StoreError extends Error {}

type ProductRow = { id: number; slug: string; name: string; description: string; category: string; price_cents: number; stock: number; hue: number; active: number };
const toProduct = (r: ProductRow): Product => ({
  id: r.id, slug: r.slug, name: r.name, description: r.description, category: r.category,
  priceCents: r.price_cents, stock: r.stock, hue: r.hue, active: !!r.active,
});

export const formatMoney = (cents: number, currency = CURRENCY) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

export const shippingFor = (subtotalCents: number) => (subtotalCents === 0 || subtotalCents >= FREE_SHIPPING_CENTS ? 0 : SHIPPING_CENTS);

// ---------- catalog ----------

const SORTS = { featured: "created_at DESC", "price-asc": "price_cents ASC", "price-desc": "price_cents DESC", name: "name COLLATE NOCASE ASC" } as const;
export type Sort = keyof typeof SORTS;

export function listProducts({ q, category, sort = "featured", includeInactive = false }: { q?: string; category?: string; sort?: Sort; includeInactive?: boolean } = {}): Product[] {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (!includeInactive) where.push("active = 1");
  if (category) { where.push("category = ?"); args.push(category); }
  if (q) {
    where.push("(name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
    const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    args.push(like, like);
  }
  const sql = `SELECT * FROM products ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ${SORTS[sort] ?? SORTS.featured}, id`;
  return (db().prepare(sql).all(...args) as ProductRow[]).map(toProduct);
}

export function getProduct(slug: string): Product | null {
  const r = db().prepare("SELECT * FROM products WHERE slug = ?").get(slug) as ProductRow | undefined;
  return r ? toProduct(r) : null;
}

export function getProductById(id: number): Product | null {
  const r = db().prepare("SELECT * FROM products WHERE id = ?").get(id) as ProductRow | undefined;
  return r ? toProduct(r) : null;
}

export function categories(): { name: string; count: number }[] {
  return db().prepare("SELECT category AS name, COUNT(*) AS count FROM products WHERE active = 1 GROUP BY category ORDER BY category").all() as { name: string; count: number }[];
}

export function saveProduct(input: { id?: number; slug: string; name: string; description: string; category: string; priceCents: number; stock: number; hue: number; active: boolean }) {
  const clash = db().prepare("SELECT id FROM products WHERE slug = ?").get(input.slug) as { id: number } | undefined;
  if (clash && clash.id !== input.id) throw new StoreError("Another product already uses that URL slug.");
  if (input.id) {
    db().prepare("UPDATE products SET slug = ?, name = ?, description = ?, category = ?, price_cents = ?, stock = ?, hue = ?, active = ? WHERE id = ?")
      .run(input.slug, input.name, input.description, input.category, input.priceCents, input.stock, input.hue, input.active ? 1 : 0, input.id);
    return input.id;
  }
  const { lastInsertRowid } = db()
    .prepare("INSERT INTO products (slug, name, description, category, price_cents, stock, hue, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(input.slug, input.name, input.description, input.category, input.priceCents, input.stock, input.hue, input.active ? 1 : 0, Date.now());
  return Number(lastInsertRowid);
}

// ---------- cart ----------

export const newCartId = () => randomBytes(16).toString("base64url");

export function getCart(cartId: string | undefined): Cart {
  const rows = cartId
    ? (db().prepare(`SELECT p.*, ci.quantity FROM cart_items ci JOIN products p ON p.id = ci.product_id
                     WHERE ci.cart_id = ? ORDER BY ci.added_at`).all(cartId) as (ProductRow & { quantity: number })[])
    : [];
  const lines = rows.map((r) => ({ product: toProduct(r), quantity: r.quantity, lineCents: r.price_cents * r.quantity }));
  const subtotalCents = lines.reduce((s, l) => s + l.lineCents, 0);
  const shippingCents = shippingFor(subtotalCents);
  return { lines, count: lines.reduce((s, l) => s + l.quantity, 0), subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
}

/** Adds to the cart, capped by stock and the per-item maximum. Returns the resulting quantity. */
export function addToCart(cartId: string, productId: number, quantity = 1): number {
  const p = getProductById(productId);
  if (!p || !p.active) throw new StoreError("That product isn't available.");
  if (p.stock === 0) throw new StoreError(`${p.name} is out of stock.`);
  const current = (db().prepare("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?").get(cartId, productId) as { quantity: number } | undefined)?.quantity ?? 0;
  const next = Math.min(current + quantity, p.stock, MAX_PER_ITEM);
  db().prepare(`INSERT INTO cart_items (cart_id, product_id, quantity, added_at) VALUES (?, ?, ?, ?)
                ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = excluded.quantity`).run(cartId, productId, next, Date.now());
  return next;
}

export function setQuantity(cartId: string, productId: number, quantity: number) {
  if (quantity <= 0) return removeFromCart(cartId, productId);
  const p = getProductById(productId);
  if (!p) return removeFromCart(cartId, productId);
  db().prepare("UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?").run(Math.min(quantity, p.stock, MAX_PER_ITEM), cartId, productId);
}

export function removeFromCart(cartId: string, productId: number) {
  db().prepare("DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?").run(cartId, productId);
}

// ---------- orders ----------

type OrderRow = {
  id: string; cart_id: string; email: string; status: OrderStatus; subtotal_cents: number; shipping_cents: number; total_cents: number; currency: string;
  stripe_session_id: string | null; shipping_name: string | null; shipping_address: string | null; created_at: number; paid_at: number | null;
};

export function getOrder(id: string): Order | null {
  const o = db().prepare("SELECT * FROM orders WHERE id = ?").get(id) as OrderRow | undefined;
  if (!o) return null;
  const items = db().prepare("SELECT product_id AS productId, name, price_cents AS priceCents, quantity FROM order_items WHERE order_id = ? ORDER BY id").all(id) as Order["items"];
  return {
    id: o.id, cartId: o.cart_id, email: o.email, status: o.status, subtotalCents: o.subtotal_cents, shippingCents: o.shipping_cents, totalCents: o.total_cents,
    currency: o.currency, stripeSessionId: o.stripe_session_id, shippingName: o.shipping_name, shippingAddress: o.shipping_address,
    createdAt: o.created_at, paidAt: o.paid_at, items,
  };
}

/**
 * Turns a cart into a pending order with prices snapshotted at this moment.
 * Stock is checked here and decremented only when payment is confirmed.
 */
export function createOrder(cartId: string, email: string): Order {
  return transaction(db(), () => {
    const cart = getCart(cartId);
    if (!cart.lines.length) throw new StoreError("Your cart is empty.");
    for (const l of cart.lines) {
      if (!l.product.active) throw new StoreError(`${l.product.name} is no longer available. Remove it to continue.`);
      if (l.quantity > l.product.stock) throw new StoreError(l.product.stock ? `Only ${l.product.stock} of ${l.product.name} left. Update the quantity to continue.` : `${l.product.name} just sold out. Remove it to continue.`);
    }
    const id = `ord_${randomBytes(12).toString("base64url")}`;
    const now = Date.now();
    db().prepare(`INSERT INTO orders (id, cart_id, email, status, subtotal_cents, shipping_cents, total_cents, currency, created_at, updated_at)
                  VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`)
      .run(id, cartId, email.toLowerCase(), cart.subtotalCents, cart.shippingCents, cart.totalCents, CURRENCY, now, now);
    const item = db().prepare("INSERT INTO order_items (order_id, product_id, name, price_cents, quantity) VALUES (?, ?, ?, ?, ?)");
    for (const l of cart.lines) item.run(id, l.product.id, l.product.name, l.product.priceCents, l.quantity);
    return getOrder(id)!;
  });
}

export function attachCheckoutSession(orderId: string, sessionId: string) {
  db().prepare("UPDATE orders SET stripe_session_id = ?, updated_at = ? WHERE id = ?").run(sessionId, Date.now(), orderId);
}

/**
 * Marks an order paid, takes the stock and empties the cart, exactly once.
 * Safe to call repeatedly (Stripe retries webhooks): later calls are no-ops.
 * Returns the names of any items that sold out between checkout and payment.
 */
export function fulfillOrder(orderId: string, details: { paymentIntent?: string | null; shippingName?: string | null; shippingAddress?: string | null } = {}): { fulfilled: boolean; oversold: string[] } {
  return transaction(db(), () => {
    const order = getOrder(orderId);
    if (!order) throw new StoreError(`Order ${orderId} not found`);
    if (order.status !== "pending") return { fulfilled: false, oversold: [] };
    const oversold: string[] = [];
    for (const item of order.items) {
      if (item.productId == null) continue;
      const { changes } = db().prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?").run(item.quantity, item.productId, item.quantity);
      if (!changes) {
        oversold.push(item.name);
        db().prepare("UPDATE products SET stock = 0 WHERE id = ?").run(item.productId);
      }
    }
    const now = Date.now();
    db().prepare("UPDATE orders SET status = 'paid', paid_at = ?, payment_intent = ?, shipping_name = ?, shipping_address = ?, updated_at = ? WHERE id = ?")
      .run(now, details.paymentIntent ?? null, details.shippingName ?? null, details.shippingAddress ?? null, now, orderId);
    db().prepare("DELETE FROM cart_items WHERE cart_id = ?").run(order.cartId);
    return { fulfilled: true, oversold };
  });
}

export function cancelPendingOrder(orderId: string) {
  db().prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'pending'").run(Date.now(), orderId);
}

/** Records a webhook event id. Returns false if it was already processed. */
export function claimEvent(eventId: string): boolean {
  const { changes } = db().prepare("INSERT OR IGNORE INTO processed_events (id, created_at) VALUES (?, ?)").run(eventId, Date.now());
  return changes === 1;
}

const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["cancelled"], paid: ["shipped", "cancelled"], shipped: ["delivered"], delivered: [], cancelled: [],
};
export const allowedTransitions = (s: OrderStatus) => NEXT_STATUS[s];

export function updateOrderStatus(orderId: string, status: OrderStatus) {
  const order = getOrder(orderId);
  if (!order) throw new StoreError("Order not found.");
  if (!NEXT_STATUS[order.status].includes(status)) throw new StoreError(`Can't change a ${order.status} order to ${status}.`);
  transaction(db(), () => {
    db().prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?").run(status, Date.now(), orderId);
    // Cancelling a paid order puts its stock back.
    if (order.status === "paid" && status === "cancelled") {
      for (const i of order.items) if (i.productId != null) db().prepare("UPDATE products SET stock = stock + ? WHERE id = ?").run(i.quantity, i.productId);
    }
  });
}

export function listOrders({ status }: { status?: OrderStatus } = {}) {
  const rows = (status
    ? db().prepare("SELECT id FROM orders WHERE status = ? ORDER BY created_at DESC LIMIT 200").all(status)
    : db().prepare("SELECT id FROM orders ORDER BY created_at DESC LIMIT 200").all()) as { id: string }[];
  return rows.map((r) => getOrder(r.id)!);
}

export function salesStats() {
  const one = <T,>(sql: string, ...a: (string | number)[]) => db().prepare(sql).get(...a) as T;
  const since = Date.now() - 30 * 86_400_000;
  const paid = "status IN ('paid','shipped','delivered')";
  return {
    revenue30d: one<{ v: number | null }>(`SELECT SUM(total_cents) AS v FROM orders WHERE ${paid} AND paid_at > ?`, since).v ?? 0,
    orders30d: one<{ v: number }>(`SELECT COUNT(*) AS v FROM orders WHERE ${paid} AND paid_at > ?`, since).v,
    toShip: one<{ v: number }>("SELECT COUNT(*) AS v FROM orders WHERE status = 'paid'").v,
    lowStock: db().prepare("SELECT name, stock FROM products WHERE active = 1 AND stock <= 5 ORDER BY stock, name").all() as { name: string; stock: number }[],
  };
}
