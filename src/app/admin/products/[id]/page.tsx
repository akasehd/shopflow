import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { getProductById, categories } from "@/lib/store";
import { AdminNav } from "../../admin-nav";
import { ProductForm } from "./product-form";

export const metadata = { title: "Edit product · Admin", robots: { index: false } };

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const product = id === "new" ? null : getProductById(Number(id));
  if (id !== "new" && !product) notFound();
  const { saved } = await searchParams;
  return (
    <>
      <h1 className="page-title">{product ? product.name : "New product"}</h1>
      <AdminNav current="products" />
      {saved && <p className="notice ok">Product created.</p>}
      <ProductForm product={product} categories={categories().map((c) => c.name)} />
      <p className="small"><Link href="/admin/products">Back to products</Link>{product?.active && <> · <Link href={`/products/${product.slug}`}>View in store</Link></>}</p>
    </>
  );
}
