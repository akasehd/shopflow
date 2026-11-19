import "server-only";
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { newCartId } from "./store";

const CART_COOKIE = "shopflow_cart";
const ADMIN_COOKIE = "shopflow_admin";
const secure = process.env.NODE_ENV === "production";

export async function getCartId(): Promise<string | undefined> {
  return (await cookies()).get(CART_COOKIE)?.value;
}

/** Returns the cart id, creating the cookie if needed. Only call from Server Actions. */
export async function ensureCartId(): Promise<string> {
  const jar = await cookies();
  let id = jar.get(CART_COOKIE)?.value;
  if (!id) {
    id = newCartId();
    jar.set(CART_COOKIE, id, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  return id;
}

// ---------- admin ----------
// A single shared admin password is enough for a small shop. The cookie holds a
// hash derived from it, so changing ADMIN_PASSWORD signs every admin out.

function adminPassword(): string | null {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  return process.env.NODE_ENV === "production" ? null : "admin";
}
export const usingDefaultAdminPassword = () => !process.env.ADMIN_PASSWORD && process.env.NODE_ENV !== "production";

const token = (pw: string) => createHash("sha256").update(`shopflow-admin:${pw}:${process.env.SESSION_SECRET ?? ""}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function adminSignIn(password: string): Promise<boolean> {
  const pw = adminPassword();
  if (!pw || !same(token(password), token(pw))) return false;
  (await cookies()).set(ADMIN_COOKIE, token(pw), { httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: 60 * 60 * 12 });
  return true;
}

export async function adminSignOut() {
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function isAdmin(): Promise<boolean> {
  const pw = adminPassword();
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  return !!pw && !!value && same(value, token(pw));
}

export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}
