"use client";

import { useActionState } from "react";
import { loginAction, type AdminState } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<AdminState, FormData>(loginAction, {});
  return (
    <form action={action} className="checkout-form">
      <label className="field">Password<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn primary block" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
