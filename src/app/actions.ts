"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import * as store from "@/lib/store";
import { ensureCartId, getCartId } from "@/lib/session";
import { stripeEnabled, createCheckoutSession } from "@/lib/payments";

export type ActionState = { error?: string; ok?: string };

const id = z.coerce.number().int().positive();
const qty = z.coerce.number().int().min(0).max(store.MAX_PER_ITEM);

export async function addToCartAction(_: ActionState, form: FormData): Promise<ActionState> {
  const productId = id.safeParse(form.get("productId"));
  const quantity = qty.safeParse(form.get("quantity") ?? 1);
  if (!productId.success || !quantity.success || quantity.data < 1) return { error: "Choose a valid quantity." };
  try {
    const total = store.addToCart(await ensureCartId(), productId.data, quantity.data);
    revalidatePath("/", "layout");
    return { ok: `Added. You have ${total} in your cart.` };
  } catch (e) {
    if (e instanceof store.StoreError) return { error: e.message };
    throw e;
  }
}

export async function updateQuantityAction(form: FormData) {
  const cartId = await getCartId();
  const productId = id.safeParse(form.get("productId"));
  const quantity = qty.safeParse(form.get("quantity"));
  if (!cartId || !productId.success || !quantity.success) return;
  store.setQuantity(cartId, productId.data, quantity.data);
  revalidatePath("/", "layout");
}

export async function removeFromCartAction(form: FormData) {
  const cartId = await getCartId();
  const productId = id.safeParse(form.get("productId"));
  if (!cartId || !productId.success) return;
  store.removeFromCart(cartId, productId.data);
  revalidatePath("/", "layout");
}

export async function checkoutAction(_: ActionState, form: FormData): Promise<ActionState> {
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email for your receipt." };
  const cartId = await getCartId();
  if (!cartId) return { error: "Your cart is empty." };

  let order: store.Order;
  try {
    order = store.createOrder(cartId, email.data);
  } catch (e) {
    if (e instanceof store.StoreError) return { error: e.message };
    throw e;
  }

  if (!stripeEnabled()) {
    if (process.env.NODE_ENV === "production") return { error: "Payments aren't configured yet. Please try again later." };
    redirect(`/checkout/test/${order.id}`);
  }
  const h = await headers();
  const origin = process.env.APP_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  redirect(await createCheckoutSession(order, origin));
}

/** Development-only stand-in for Stripe: confirms the order through the same fulfilment path. */
export async function completeTestCheckoutAction(form: FormData) {
  if (stripeEnabled() || process.env.NODE_ENV === "production") throw new Error("Test checkout is disabled");
  const orderId = String(form.get("orderId"));
  store.fulfillOrder(orderId, { shippingName: String(form.get("name") || "Test Customer"), shippingAddress: String(form.get("address") || "Test address") });
  revalidatePath("/", "layout");
  redirect(`/orders/${orderId}?checkout=success`);
}
