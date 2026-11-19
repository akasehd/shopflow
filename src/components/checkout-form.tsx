"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { checkoutAction, type ActionState } from "@/app/actions";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button className="btn primary lg block" disabled={pending}>{pending ? "Redirecting to payment…" : label}</button>;
}

export function CheckoutForm({ label }: { label: string }) {
  const [state, action] = useActionState<ActionState, FormData>(checkoutAction, {});
  return (
    <form action={action} className="checkout-form">
      <label className="field">
        Email for your receipt
        <input name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <Submit label={label} />
    </form>
  );
}
