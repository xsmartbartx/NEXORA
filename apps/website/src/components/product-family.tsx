import Link from "next/link";
import type { NavCategory, NavProduct } from "@nexora/chrome";
import { tileArt } from "@/components/art/svg-art";
import { SvgArtwork } from "@/components/art/svg-artwork";

/** One product tile: art in the product's hue, name, lifecycle, tagline, Learn more and Open. */
export function ProductTile({
  product,
  as: Heading = "h4",
}: {
  product: NavProduct;
  as?: "h3" | "h4";
}) {
  const art = tileArt[product.art];
  return (
    <article className="tile" data-art={product.art}>
      <div className="tile__art art">{art ? <SvgArtwork art={art} /> : null}</div>
      <div className="tile__body">
        <Heading className="t-title-2 tile__title">
          {product.name}
          {product.badge ? <span className="badge badge-neutral">{product.badge}</span> : null}
        </Heading>
        <p className="tile__tag">{product.tagline}</p>
        <p className="tile__links">
          <Link className="link-more" href={product.href}>
            Learn more<span className="visually-hidden"> about {product.name}</span>
          </Link>
          <a className="link-more" href={product.openHref}>
            Open<span className="visually-hidden"> {product.name}</span>
          </a>
        </p>
      </div>
    </article>
  );
}

function Group({ category, single }: { category: NavCategory; single: boolean }) {
  return (
    <section className="family__group" aria-labelledby={`fam-${category.id}`}>
      <div className="family__group-head">
        <h3 className="t-title-1" id={`fam-${category.id}`}>
          {category.label}
        </h3>
        <p>
          {category.products.length} {category.products.length === 1 ? "product" : "products"}
        </p>
      </div>
      <div className={single ? "tiles is-1up" : "tiles"}>
        {category.products.map((product) => (
          <ProductTile key={product.slug} product={product} />
        ))}
      </div>
    </section>
  );
}

/**
 * The product family, grouped by registry category. A category with several
 * products gets a group of its own; runs of single-product categories sit
 * side by side, two to a row, so their tiles match the two-up tiles above.
 */
export function ProductFamily({ categories }: { categories: NavCategory[] }) {
  const rows: NavCategory[][] = [];
  for (const category of categories) {
    const last = rows.at(-1);
    const single = category.products.length === 1;
    if (single && last && last.length === 1 && last[0].products.length === 1) last.push(category);
    else rows.push([category]);
  }

  return (
    <div className="family">
      {rows.map((row) =>
        row.length === 1 ? (
          <Group key={row[0].id} category={row[0]} single={false} />
        ) : (
          <div className="family__row" key={row.map((category) => category.id).join("-")}>
            {row.map((category) => (
              <Group key={category.id} category={category} single />
            ))}
          </div>
        ),
      )}
    </div>
  );
}
