# ShopFlow

An e-commerce storefront and admin built with Next.js, TypeScript and Stripe. It runs a small shop end to end: browse and search the catalog, add to cart, pay on Stripe Checkout, and manage orders and stock from an admin dashboard.

The interesting part is the order flow. An order is only marked paid when a **signed Stripe webhook** says so, never because a browser landed on a success page. That one rule removes a whole class of fake-order and lost-order bugs, and the code around it is built to be safe when Stripe retries, delivers events twice, or a payment settles hours later.

## Features

**Storefront**
- Catalog with categories, search and sorting, product pages with related items and `Product` structured data
- Persistent cart in a cookie-keyed database cart, capped by stock and a per-item maximum
- Free-shipping threshold with a "spend X more" hint
- Order status page that updates itself while payment is being confirmed

**Payments**
- Stripe Checkout with prices taken from a server-side order snapshot, never from the client
- Webhook-confirmed orders with signature verification, idempotency and async payment support
- Abandoned checkouts expire after 30 minutes and their pending orders are cancelled
- A local **test checkout** when no Stripe key is set, so the whole flow runs on a laptop (disabled in production)

**Admin** (`/admin`)
- Revenue, order and low-stock overview
- Orders filtered by status, with enforced transitions: paid, then shipped, then delivered, or cancelled
- Cancelling a paid order returns its stock
- Product create and edit with validation, slug generation, stock and visibility

## Quick start

Requires Node.js 22.13 or newer (it uses the built-in `node:sqlite`).

```bash
npm install
npm run dev
```

Open http://localhost:3000. The database is created and seeded with a demo catalog on first run. With no Stripe key configured, checkout goes to a local test page that confirms the order through the same fulfilment code the webhook uses. The admin is at http://localhost:3000/admin with the password `admin` in development.

### Using real Stripe (test mode)

1. Copy `.env.example` to `.env.local` and set `STRIPE_SECRET_KEY` to your test secret key.
2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and forward webhooks:
   ```bash
   npm run stripe:listen
   ```
3. Put the `whsec_...` secret it prints into `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`.
4. Check out with the test card `4242 4242 4242 4242`, any future date and any CVC.

## How the order flow works

```
Cart ──createOrder──▶ Order (pending, prices snapshotted, stock checked)
                         │
                         ▼
               Stripe Checkout Session ──▶ customer pays on stripe.com
                         │
     checkout.session.completed (signed webhook)
                         │
                         ▼
                fulfillOrder (one transaction)
                 ├─ order: pending → paid
                 ├─ stock decremented
                 └─ cart emptied
```

The design decisions behind it:

- **Prices are snapshotted.** `createOrder` copies each item's name and price into `order_items`. Editing a product later never changes what a customer was charged, and the Checkout Session is built from the snapshot, so a tampered form can't change the price.
- **Stock is checked at checkout and taken at payment.** Checking early stops people from paying for something already sold out. Taking stock only on payment means abandoned checkouts don't lock up inventory. If two customers pay for the last unit at the same moment, the second order is still honoured, and the oversell is logged for follow-up rather than leaving a paid customer without an order.
- **Fulfilment is idempotent.** `fulfillOrder` only acts on a `pending` order, so calling it twice is harmless.
- **Event handling is atomic.** Each Stripe event id is recorded in `processed_events` in the same transaction that applies it. A duplicate delivery is skipped. If applying an event fails, the record rolls back with it, so Stripe's retry is processed instead of being mistaken for a duplicate. Transactions nest through savepoints, which is what lets the webhook handler wrap `fulfillOrder`.
- **Async payment methods are supported.** If a session completes with `payment_status: "unpaid"`, the order stays pending until `checkout.session.async_payment_succeeded` arrives.

## Project structure

```
src/
  lib/
    store.ts          Catalog, cart, orders, fulfilment, admin queries (framework-free)
    payments.ts       Stripe Checkout Session creation and webhook event handling
    db.ts             SQLite schema, migrations, nested transactions, demo seed
    session.ts        Cart cookie and admin authentication
  app/
    page.tsx          Catalog with search, categories and sorting
    products/[slug]   Product page
    cart              Cart and checkout
    checkout/test     Local stand-in for Stripe (development only)
    orders/[id]       Order status
    api/stripe/webhook  Signed webhook endpoint
    admin/            Dashboard, orders, products
  components/         Add-to-cart, checkout form, generated product artwork
test/store.test.ts    Catalog, cart, order, fulfilment and webhook tests
```

## Testing

```bash
npm test
```

The tests run the store against an in-memory database. They cover search escaping, stock caps, shipping rules, price snapshots, stock checks at checkout, single fulfilment, overselling, status transitions and restocking, nested transaction rollback, duplicate and async webhook events, session expiry, rollback of a failed event so its retry is applied, and signature verification.

## Deployment

ShopFlow needs a Node process with a persistent disk for SQLite, such as Render, Fly.io, Railway or a VPS. In production:

- Set `APP_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`
- Point `SHOPFLOW_DB` at the mounted volume
- In the Stripe dashboard, add a webhook endpoint at `https://your-domain/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`

Refunds for cancelled paid orders are issued from the Stripe dashboard. The admin cancel action restocks the items but doesn't move money.

## License

MIT © Raymond Pingol Blanco Jr.
