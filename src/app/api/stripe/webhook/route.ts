import type { NextRequest } from "next/server";
import { stripe, handleStripeEvent } from "@/lib/payments";

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) return new Response("Stripe is not configured", { status: 503 });

  // The signature covers the exact bytes Stripe sent, so read the raw body.
  const body = await req.text();
  const signature = req.headers.get("stripe-signature") ?? "";
  let event;
  try {
    event = stripe().webhooks.constructEvent(body, signature, secret);
  } catch (e) {
    return new Response(`Invalid signature: ${(e as Error).message}`, { status: 400 });
  }

  try {
    const result = handleStripeEvent(event);
    return Response.json({ received: true, ...result });
  } catch (e) {
    console.error("[stripe] webhook handling failed", e);
    // A 500 makes Stripe retry. The failed attempt rolled back its claim on the event id, so the retry is processed.
    return new Response("Webhook handler failed", { status: 500 });
  }
}
