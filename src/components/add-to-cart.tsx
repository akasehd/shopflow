"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { addToCartAction, type ActionState } from "@/app/actions";

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button className="btn primary lg" disabled={disabled || pending}>{pending ? "Adding…" : "Add to cart"}</button>;
}

export function AddToCart({ productId, stock, max }: { productId: number; stock: number; max: number }) {
  const [state, action] = useActionState<ActionState, FormData>(addToCartAction, {});
  if (stock === 0) return <p className="notice">Sold out. Check back soon.</p>;
  return (
    <form action={action} className="add-form">
      <input type="hidden" name="productId" value={productId} />
      <label className="qty">
        <span>Quantity</span>
        <select name="quantity" defaultValue="1">
          {Array.from({ length: Math.min(stock, max) }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
        </select>
      </label>
      <Submit disabled={false} />
      <p role="status" className={state.error ? "error" : "ok"}>
        {state.error ?? state.ok}
        {state.ok && <> <Link href="/cart">View cart</Link></>}
      </p>
    </form>
  );
}
