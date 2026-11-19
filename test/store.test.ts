import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { resetDbForTests, db, transaction } from "@/lib/db";
import * as store from "@/lib/store";
import { handleStripeEvent } from "@/lib/payments";

let cart: string;
const product = (over: Partial<Parameters<typeof store.saveProduct>[0]> = {}) => {
  const id = store.saveProduct({ slug: `p-${Math.random().toString(36).slice(2, 8)}`, name: "Lamp", description: "A lamp", category: "Lighting", priceCents: 2500, stock: 5, hue: 40, active: true, ...over });
  return store.getProductById(id)!;
};

beforeEach(() => {
  resetDbForTests();
  cart = store.newCartId();
});

describe("catalog", () => {
  it("seeds a demo catalog on first run", () => {
    resetDbForTests(true);
    expect(store.listProducts().length).toBeGreaterThan(5);
    expect(store.categories().map((c) => c.name)).toContain("Lighting");
  });

  it("filters, searches safely and sorts", () => {
    product({ name: "Desk Lamp", category: "Lighting", priceCents: 9000 });
    product({ name: "Mug", category: "Kitchen", priceCents: 1200, description: "100% stoneware" });
    product({ name: "Hidden", active: false });
    expect(store.listProducts({ category: "Kitchen" }).map((p) => p.name)).toEqual(["Mug"]);
    expect(store.listProducts({ q: "100%" }).map((p) => p.name)).toEqual(["Mug"]);
    expect(store.listProducts({ q: "%" }).map((p) => p.name)).toEqual(["Mug"]); // % is literal, not a wildcard
    expect(store.listProducts({ sort: "price-asc" }).map((p) => p.name)).toEqual(["Mug", "Desk Lamp"]);
    expect(store.listProducts().some((p) => p.name === "Hidden")).toBe(false);
  });

  it("rejects duplicate slugs", () => {
    product({ slug: "lamp" });
    expect(() => product({ slug: "lamp" })).toThrow(store.StoreError);
  });
});

describe("cart", () => {
  it("adds items, caps by stock and computes totals", () => {
    const lamp = product({ priceCents: 2500, stock: 3 });
    expect(store.addToCart(cart, lamp.id, 2)).toBe(2);
    expect(store.addToCart(cart, lamp.id, 5)).toBe(3); // capped at stock
    const c = store.getCart(cart);
    expect(c).toMatchObject({ count: 3, subtotalCents: 7500, shippingCents: 0, totalCents: 7500 });
  });

  it("charges shipping under the free-shipping threshold", () => {
    const mug = product({ priceCents: 1200 });
    store.addToCart(cart, mug.id);
    expect(store.getCart(cart)).toMatchObject({ subtotalCents: 1200, shippingCents: store.SHIPPING_CENTS, totalCents: 1200 + store.SHIPPING_CENTS });
  });

  it("refuses out-of-stock and inactive products", () => {
    expect(() => store.addToCart(cart, product({ stock: 0 }).id)).toThrow(/out of stock/);
    expect(() => store.addToCart(cart, product({ active: false }).id)).toThrow(/isn't available/);
  });

  it("updates and removes lines", () => {
    const p = product({ stock: 20 });
    store.addToCart(cart, p.id);
    store.setQuantity(cart, p.id, 50);
    expect(store.getCart(cart).count).toBe(store.MAX_PER_ITEM);
    store.setQuantity(cart, p.id, 0);
    expect(store.getCart(cart).lines).toHaveLength(0);
  });
});

describe("orders", () => {
  it("snapshots prices so later price changes don't affect the order", () => {
    const p = product({ priceCents: 4000 });
    store.addToCart(cart, p.id, 2);
    const order = store.createOrder(cart, "Buyer@Example.com");
    store.saveProduct({ ...p, priceCents: 9999 });
    const saved = store.getOrder(order.id)!;
    expect(saved).toMatchObject({ status: "pending", email: "buyer@example.com", subtotalCents: 8000, totalCents: 8000 });
    expect(saved.items[0]).toMatchObject({ name: p.name, priceCents: 4000, quantity: 2 });
  });

  it("blocks checkout when stock ran out after adding to cart", () => {
    const p = product({ stock: 2 });
    store.addToCart(cart, p.id, 2);
    store.saveProduct({ ...p, stock: 1 });
    expect(() => store.createOrder(cart, "a@example.com")).toThrow(/Only 1/);
    expect(() => store.createOrder(store.newCartId(), "a@example.com")).toThrow(/empty/);
  });

  it("fulfils once: takes stock, clears the cart and ignores repeats", () => {
    const p = product({ stock: 5 });
    store.addToCart(cart, p.id, 2);
    const order = store.createOrder(cart, "a@example.com");
    expect(store.getProductById(p.id)!.stock).toBe(5); // not taken until paid

    expect(store.fulfillOrder(order.id).fulfilled).toBe(true);
    expect(store.fulfillOrder(order.id).fulfilled).toBe(false);
    expect(store.getProductById(p.id)!.stock).toBe(3);
    expect(store.getOrder(order.id)!.status).toBe("paid");
    expect(store.getCart(cart).lines).toHaveLength(0);
  });

  it("reports oversold items without failing the payment", () => {
    const p = product({ stock: 1 });
    const other = store.newCartId();
    store.addToCart(cart, p.id, 1);
    store.addToCart(other, p.id, 1);
    const a = store.createOrder(cart, "a@example.com");
    const b = store.createOrder(other, "b@example.com");
    expect(store.fulfillOrder(a.id).oversold).toEqual([]);
    expect(store.fulfillOrder(b.id).oversold).toEqual([p.name]);
    expect(store.getProductById(p.id)!.stock).toBe(0);
  });

  it("enforces status transitions and restocks cancelled paid orders", () => {
    const p = product({ stock: 4 });
    store.addToCart(cart, p.id, 3);
    const order = store.createOrder(cart, "a@example.com");
    expect(() => store.updateOrderStatus(order.id, "shipped")).toThrow(/pending/);
    store.fulfillOrder(order.id);
    store.updateOrderStatus(order.id, "cancelled");
    expect(store.getProductById(p.id)!.stock).toBe(4);
    expect(() => store.updateOrderStatus(order.id, "paid")).toThrow(store.StoreError);
  });

  it("summarises sales", () => {
    const p = product({ priceCents: 8000, stock: 3 });
    store.addToCart(cart, p.id, 1);
    store.fulfillOrder(store.createOrder(cart, "a@example.com").id);
    const stats = store.salesStats();
    expect(stats).toMatchObject({ revenue30d: 8000, orders30d: 1, toShip: 1 });
    expect(stats.lowStock).toEqual([{ name: p.name, stock: 2 }]);
  });
});

describe("transactions", () => {
  it("nests as savepoints and rolls back inner work with the outer transaction", () => {
    const p = product({ stock: 9 });
    expect(() =>
      transaction(db(), () => {
        transaction(db(), () => db().prepare("UPDATE products SET stock = 1 WHERE id = ?").run(p.id));
        throw new Error("outer fails");
      }),
    ).toThrow("outer fails");
    expect(store.getProductById(p.id)!.stock).toBe(9);
  });
});

describe("stripe webhook handling", () => {
  const sessionEvent = (id: string, type: string, orderId: string, payment_status = "paid") =>
    ({
      id, type, object: "event",
      data: { object: { id: "cs_test_1", object: "checkout.session", metadata: { order_id: orderId }, payment_status, payment_intent: "pi_123",
        collected_information: { shipping_details: { name: "Ada L", address: { line1: "1 Main St", city: "Pasig", postal_code: "1600", country: "PH" } } } } },
    }) as unknown as Stripe.Event;

  it("marks the order paid with shipping details and ignores duplicate deliveries", () => {
    const p = product();
    store.addToCart(cart, p.id);
    const order = store.createOrder(cart, "a@example.com");
    expect(handleStripeEvent(sessionEvent("evt_1", "checkout.session.completed", order.id)).handled).toBe(true);
    expect(handleStripeEvent(sessionEvent("evt_1", "checkout.session.completed", order.id)).note).toBe("duplicate event");
    expect(store.getOrder(order.id)).toMatchObject({ status: "paid", shippingName: "Ada L", shippingAddress: "1 Main St, Pasig 1600, PH" });
  });

  it("waits for async payment methods to settle", () => {
    const p = product();
    store.addToCart(cart, p.id);
    const order = store.createOrder(cart, "a@example.com");
    handleStripeEvent(sessionEvent("evt_a", "checkout.session.completed", order.id, "unpaid"));
    expect(store.getOrder(order.id)!.status).toBe("pending");
    handleStripeEvent(sessionEvent("evt_b", "checkout.session.async_payment_succeeded", order.id));
    expect(store.getOrder(order.id)!.status).toBe("paid");
  });

  it("cancels the pending order when the session expires", () => {
    const p = product();
    store.addToCart(cart, p.id);
    const order = store.createOrder(cart, "a@example.com");
    handleStripeEvent(sessionEvent("evt_x", "checkout.session.expired", order.id, "unpaid"));
    expect(store.getOrder(order.id)!.status).toBe("cancelled");
  });

  it("releases the event claim when processing fails, so Stripe's retry is applied", () => {
    const p = product();
    store.addToCart(cart, p.id);
    const order = store.createOrder(cart, "a@example.com");
    const spy = vi.spyOn(store, "fulfillOrder").mockImplementationOnce(() => { throw new Error("disk full"); });
    expect(() => handleStripeEvent(sessionEvent("evt_retry", "checkout.session.completed", order.id))).toThrow("disk full");
    spy.mockRestore();
    expect(handleStripeEvent(sessionEvent("evt_retry", "checkout.session.completed", order.id)).handled).toBe(true);
    expect(store.getOrder(order.id)!.status).toBe("paid");
  });

  it("verifies signatures with the webhook secret", () => {
    const s = new Stripe("sk_test_dummy");
    const payload = JSON.stringify({ id: "evt_sig", object: "event", type: "ping", data: { object: {} } });
    const secret = "whsec_test_secret";
    const header = s.webhooks.generateTestHeaderString({ payload, secret });
    expect(s.webhooks.constructEvent(payload, header, secret).id).toBe("evt_sig");
    expect(() => s.webhooks.constructEvent(payload, header, "whsec_wrong")).toThrow();
    expect(() => s.webhooks.constructEvent(payload.replace("ping", "pong"), header, secret)).toThrow();
  });
});
