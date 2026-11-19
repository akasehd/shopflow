import Link from "next/link";
import { listProducts, categories, formatMoney, type Sort } from "@/lib/store";
import { ProductArt } from "@/components/product-art";

const SORT_LABELS: Record<Sort, string> = { featured: "Featured", "price-asc": "Price: low to high", "price-desc": "Price: high to low", name: "Name" };

export default async function Shop({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; sort?: string }> }) {
  const { q, category, sort } = await searchParams;
  const s = (sort && sort in SORT_LABELS ? sort : "featured") as Sort;
  const products = listProducts({ q: q?.trim() || undefined, category, sort: s });
  const cats = categories();
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ q, category, sort, ...patch }).filter(([, v]) => v) as [string, string][]);
    return p.size ? `/?${p}` : "/";
  };

  return (
    <>
      {!q && !category && (
        <section className="hero">
          <h1>Goods for a better desk.</h1>
          <p>Lamps, shelves, paper and small comforts for the place you do your best work. Free shipping over $75.</p>
        </section>
      )}
      <div className="toolbar">
        <nav className="chips" aria-label="Categories">
          <Link href={href({ category: undefined })} className={!category ? "chip on" : "chip"}>All</Link>
          {cats.map((c) => (
            <Link key={c.name} href={href({ category: c.name })} className={category === c.name ? "chip on" : "chip"}>{c.name}</Link>
          ))}
        </nav>
        <form className="sort">
          {q && <input type="hidden" name="q" value={q} />}
          {category && <input type="hidden" name="category" value={category} />}
          <label>Sort <select name="sort" defaultValue={s}>{Object.entries(SORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <button className="btn ghost sm">Apply</button>
        </form>
      </div>
      {q && <p className="muted results">{products.length} {products.length === 1 ? "result" : "results"} for “{q}” · <Link href={href({ q: undefined })}>Clear search</Link></p>}
      <ul className="grid">
        {products.map((p) => (
          <li key={p.id}>
            <Link href={`/products/${p.slug}`} className="product-card">
              <ProductArt hue={p.hue} category={p.category} name={p.name} className="art" />
              <div className="info">
                <span className="muted small">{p.category}</span>
                <strong>{p.name}</strong>
                <span className="price">{formatMoney(p.priceCents)}{p.stock === 0 && <span className="badge">Sold out</span>}{p.stock > 0 && p.stock <= 5 && <span className="badge warn">Only {p.stock} left</span>}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {products.length === 0 && <p className="empty">No products match. <Link href="/">See everything</Link>.</p>}
    </>
  );
}
