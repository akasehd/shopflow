import { redirect } from "next/navigation";
import { isAdmin, usingDefaultAdminPassword } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Admin sign in", robots: { index: false } };

export default async function AdminLogin() {
  if (await isAdmin()) redirect("/admin");
  return (
    <section className="narrow">
      <h1 className="page-title">Store admin</h1>
      {usingDefaultAdminPassword() && <p className="notice">Development mode: the password is <code>admin</code>. Set <code>ADMIN_PASSWORD</code> before deploying.</p>}
      <LoginForm />
    </section>
  );
}
