"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import * as store from "@/lib/store";
import { adminSignIn, adminSignOut, requireAdmin } from "@/lib/session";

export type AdminState = { error?: string; ok?: string };

export async function loginAction(_: AdminState, form: FormData): Promise<AdminState> {
  // Slow down guessing a little; a real deployment should also rate limit at the edge.
  await new Promise((r) => setTimeout(r, 400));
  if (!(await adminSignIn(String(form.get("password") ?? "")))) return { error: "Incorrect password." };
  redirect("/admin");
}

export async function logoutAction() {
  await adminSignOut();
  redirect("/admin/login");
}

export async function setStatusAction(form: FormData) {
  await requireAdmin();
  const status = z.enum(["pending", "paid", "shipped", "delivered", "cancelled"]).parse(form.get("status"));
  const id = String(form.get("orderId"));
  store.updateOrderStatus(id, status);
  revalidatePath("/admin");
  revalidatePath(`/admin/orders/${id}`);
}

const productSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(1, "Name is required").max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes"),
  category: z.string().trim().min(1, "Category is required").max(40),
  description: z.string().trim().min(1, "Description is required").max(2000),
  price: z.coerce.number().positive("Price must be more than zero").max(100000),
  stock: z.coerce.number().int().min(0).max(100000),
  hue: z.coerce.number().int().min(0).max(360),
  active: z.literal("on").optional(),
});

export async function saveProductAction(_: AdminState, form: FormData): Promise<AdminState> {
  await requireAdmin();
  const raw = Object.fromEntries(form.entries());
  if (!raw.id) delete raw.id;
  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(". ") };
  const d = parsed.data;
  try {
    const id = store.saveProduct({ ...d, priceCents: Math.round(d.price * 100), active: d.active === "on" });
    revalidatePath("/", "layout");
    if (!d.id) redirect(`/admin/products/${id}?saved=1`);
    return { ok: "Saved." };
  } catch (e) {
    if (e instanceof store.StoreError) return { error: e.message };
    throw e;
  }
}
