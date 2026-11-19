import "server-only";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { SEED_PRODUCTS } from "./seed";

const MIGRATIONS = [
  `CREATE TABLE products (
     id          INTEGER PRIMARY KEY,
     slug        TEXT NOT NULL UNIQUE,
     name        TEXT NOT NULL,
     description TEXT NOT NULL,
     category    TEXT NOT NULL,
     price_cents INTEGER NOT NULL CHECK (price_cents > 0),
     stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
     hue         INTEGER NOT NULL DEFAULT 220,
     active      INTEGER NOT NULL DEFAULT 1,
     created_at  INTEGER NOT NULL
   );
   CREATE INDEX idx_products_category ON products(category, active);
   CREATE TABLE cart_items (
     cart_id    TEXT NOT NULL,
     product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
     quantity   INTEGER NOT NULL CHECK (quantity > 0),
     added_at   INTEGER NOT NULL,
     PRIMARY KEY (cart_id, product_id)
   );
   CREATE TABLE orders (
     id                TEXT PRIMARY KEY,
     cart_id           TEXT NOT NULL,
     email             TEXT NOT NULL,
     status            TEXT NOT NULL CHECK (status IN ('pending','paid','shipped','delivered','cancelled')),
     subtotal_cents    INTEGER NOT NULL,
     shipping_cents    INTEGER NOT NULL,
     total_cents       INTEGER NOT NULL,
     currency          TEXT NOT NULL,
     stripe_session_id TEXT UNIQUE,
     payment_intent    TEXT,
     shipping_name     TEXT,
     shipping_address  TEXT,
     created_at        INTEGER NOT NULL,
     paid_at           INTEGER,
     updated_at        INTEGER NOT NULL
   );
   CREATE INDEX idx_orders_status ON orders(status, created_at);
   CREATE TABLE order_items (
     id          INTEGER PRIMARY KEY,
     order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
     product_id  INTEGER REFERENCES products(id) ON DELETE SET NULL,
     name        TEXT NOT NULL,
     price_cents INTEGER NOT NULL,
     quantity    INTEGER NOT NULL
   );
   CREATE INDEX idx_order_items_order ON order_items(order_id);
   CREATE TABLE processed_events (
     id         TEXT PRIMARY KEY,
     created_at INTEGER NOT NULL
   );`,
];

function open(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)");
  const applied = new Set((db.prepare("SELECT version FROM schema_migrations").all() as { version: number }[]).map((r) => r.version));
  MIGRATIONS.forEach((sql, i) => {
    if (applied.has(i + 1)) return;
    transaction(db, () => {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (version) VALUES (?)").run(i + 1);
    });
  });
  // A fresh store starts with the demo catalog so there's something to browse.
  if ((db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n === 0 && process.env.SHOPFLOW_SEED !== "0") {
    const insert = db.prepare("INSERT INTO products (slug, name, description, category, price_cents, stock, hue, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    transaction(db, () => SEED_PRODUCTS.forEach((p, i) => insert.run(p.slug, p.name, p.description, p.category, p.priceCents, p.stock, p.hue, Date.now() - i * 1000)));
  }
  return db;
}

const depth = new WeakMap<DatabaseSync, number>();

/**
 * Runs `fn` atomically. Nested calls become savepoints, so a helper that uses a
 * transaction can be composed into a larger one and still roll back with it.
 */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  const level = depth.get(db) ?? 0;
  const sp = `sp_${level}`;
  db.exec(level === 0 ? "BEGIN IMMEDIATE" : `SAVEPOINT ${sp}`);
  depth.set(db, level + 1);
  try {
    const out = fn();
    db.exec(level === 0 ? "COMMIT" : `RELEASE ${sp}`);
    return out;
  } catch (e) {
    db.exec(level === 0 ? "ROLLBACK" : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  } finally {
    depth.set(db, level);
  }
}

const g = globalThis as unknown as { __shopflowDb?: DatabaseSync };

export function db(): DatabaseSync {
  g.__shopflowDb ??= open(process.env.SHOPFLOW_DB ?? "./data/shopflow.db");
  return g.__shopflowDb;
}

export function resetDbForTests(seed = false) {
  g.__shopflowDb?.close();
  const prev = process.env.SHOPFLOW_SEED;
  process.env.SHOPFLOW_SEED = seed ? "1" : "0";
  g.__shopflowDb = open(":memory:");
  process.env.SHOPFLOW_SEED = prev;
}
