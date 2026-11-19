import Stripe from "stripe";
import { db, transaction } from "./db";
import { attachCheckoutSession, cancelPendingOrder, claimEvent, fulfillOrder, getOrder, type Order } from "./store";

let client: Stripe | null = null;

/** Stripe is optional in development: without a key the store uses a local test checkout. */
export const stripeEnabled = () => !!process.env.STRIPE_SECRET_KEY;

export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

/** Creates a hosted Checkout Session for a pending order. Prices come from the order snapshot, never the client. */
export async function createCheckoutSession(order: Order, origin: string): Promise<string> {
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer_email: order.email,
    client_reference_id: order.id,
    metadata: { order_id: order.id },
    payment_intent_data: { metadata: { order_id: order.id } },
    line_items: order.items.map((i) => ({
      quantity: i.quantity,
      price_data: { currency: order.currency, unit_amount: i.priceCents, product_data: { name: i.name } },
    })),
    shipping_address_collection: { allowed_countries: ["US", "CA", "GB", "AU", "PH", "SG", "DE", "FR", "NL"] },
    shipping_options: [{
      shipping_rate_data: {
        display_name: order.shippingCents === 0 ? "Free shipping" : "Standard shipping",
        type: "fixed_amount",
        fixed_amount: { amount: order.shippingCents, currency: order.currency },
        delivery_estimate: { minimum: { unit: "business_day", value: 3 }, maximum: { unit: "business_day", value: 7 } },
      },
    }],
    // Abandoned sessions expire after 30 minutes and the pending order is cancelled.
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    success_url: `${origin}/orders/${order.id}?checkout=success`,
    cancel_url: `${origin}/cart?checkout=cancelled`,
  });
  attachCheckoutSession(order.id, session.id);
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return session.url;
}

const formatAddress = (a?: Stripe.Address | null) =>
  a ? [a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(" "), a.country].filter(Boolean).join(", ") : null;

/**
 * Applies a verified Stripe event. The order is only marked paid here, never on
 * the success page: a redirect can be faked or never happen, a signed webhook can't.
 */
export function handleStripeEvent(event: Stripe.Event): { handled: boolean; note?: string } {
  // Claiming the event and applying it share one transaction: if applying fails,
  // the claim rolls back too and Stripe's retry gets processed instead of skipped.
  return transaction(db(), () => applyEvent(event));
}

function applyEvent(event: Stripe.Event): { handled: boolean; note?: string } {
  if (!claimEvent(event.id)) return { handled: false, note: "duplicate event" };

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object as Stripe.Checkout.Session;
      const orderId = s.metadata?.order_id;
      if (!orderId || !getOrder(orderId)) return { handled: false, note: "unknown order" };
      // Some payment methods complete the session before the money arrives.
      if (s.payment_status !== "paid") return { handled: true, note: "awaiting async payment" };
      const shipping = s.collected_information?.shipping_details;
      const result = fulfillOrder(orderId, {
        paymentIntent: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null,
        shippingName: shipping?.name ?? s.customer_details?.name ?? null,
        shippingAddress: formatAddress(shipping?.address ?? s.customer_details?.address),
      });
      if (result.oversold.length) console.warn(`[orders] ${orderId} paid but oversold: ${result.oversold.join(", ")}`);
      return { handled: true };
    }
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.metadata?.order_id) cancelPendingOrder(s.metadata.order_id);
      return { handled: true };
    }
    default:
      return { handled: false, note: `ignored ${event.type}` };
  }
}
