import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProduct, listProducts, formatMoney, MAX_PER_ITEM } from "@/lib/store";
import { ProductArt } from "@/components/product-art";
import { AddToCart } from "@/components/add-to-cart";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = getProduct((await params).slug);
  return p ? { title: p.name, description: p.description } : {};
}

export default async function ProductPage({ params }: Props) {
  const p = getProduct((await params).slug);
  if (!p || !p.active) notFound();
  const related = listProducts({ category: p.category }).filter((x) => x.id !== p.id).slice(0, 3);

  const jsonLd = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, category: p.category,
    offers: { "@type": "Offer", price: (p.priceCents / 100).toFixed(2), priceCurrency: "USD", availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav className="crumbs muted small"><Link href="/">Shop</Link> / <Link href={`/?category=${encodeURIComponent(p.category)}`}>{p.category}</Link></nav>
      <article className="product">
        <ProductArt hue={p.hue} category={p.category} name={p.name} className="product-art" />
        <div>
          <h1>{p.name}</h1>
          <p className="price lg">{formatMoney(p.priceCents)}</p>
          <p className="description">{p.description}</p>
          <p className="muted small stock">{p.stock === 0 ? "Out of stock" : p.stock <= 5 ? `Only ${p.stock} left in stock` : "In stock, ships in 1 to 2 business days"}</p>
          <AddToCart productId={p.id} stock={p.stock} max={MAX_PER_ITEM} />
          <ul className="perks muted small">
            <li>Free shipping on orders over $75</li>
            <li>30-day returns, no questions asked</li>
            <li>Secure checkout with Stripe</li>
          </ul>
        </div>
      </article>
      {related.length > 0 && (
        <section className="related">
          <h2>More in {p.category}</h2>
          <ul className="grid">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/products/${r.slug}`} className="product-card">
                  <ProductArt hue={r.hue} category={r.category} name={r.name} className="art" />
                  <div className="info"><strong>{r.name}</strong><span className="price">{formatMoney(r.priceCents)}</span></div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
