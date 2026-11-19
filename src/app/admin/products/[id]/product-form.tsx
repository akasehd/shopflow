"use client";

import { useActionState, useState } from "react";
import type { Product } from "@/lib/store";
import { ProductArt } from "@/components/product-art";
import { saveProductAction, type AdminState } from "../../actions";

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function ProductForm({ product, categories }: { product: Product | null; categories: string[] }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(saveProductAction, {});
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!product);
  const [hue, setHue] = useState(product?.hue ?? 210);
  const [category, setCategory] = useState(product?.category ?? categories[0] ?? "Desk");

  return (
    <form action={action} className="product-form">
      {product && <input type="hidden" name="id" value={product.id} />}
      <div className="fields">
        <label className="field">Name
          <input name="name" value={name} required onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} />
        </label>
        <label className="field">URL slug
          <input name="slug" value={slug} required onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }} />
        </label>
        <label className="field">Category
          <input name="category" list="categories" value={category} onChange={(e) => setCategory(e.target.value)} required />
          <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <div className="row2">
          <label className="field">Price (USD)<input name="price" type="number" step="0.01" min="0.01" defaultValue={product ? (product.priceCents / 100).toFixed(2) : ""} required /></label>
          <label className="field">Stock<input name="stock" type="number" min="0" step="1" defaultValue={product?.stock ?? 0} required /></label>
        </div>
        <label className="field">Description<textarea name="description" rows={5} defaultValue={product?.description} required /></label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={product?.active ?? true} /> Visible in the store</label>
      </div>
      <div className="preview">
        <ProductArt hue={hue} category={category} name={name || "Preview"} className="art" />
        <label className="field">Artwork colour<input type="range" name="hue" min="0" max="360" value={hue} onChange={(e) => setHue(Number(e.target.value))} /></label>
      </div>
      <div className="actions">
        {state.error && <p className="error" role="alert">{state.error}</p>}
        {state.ok && <p className="ok" role="status">{state.ok}</p>}
        <button className="btn primary" disabled={pending}>{pending ? "Saving…" : "Save product"}</button>
      </div>
    </form>
  );
}
